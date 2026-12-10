import "server-only";
import connectDb from "@/database/mongodb/connect";
import { DailyUpdateModel } from "@/database/mongodb/models/daily-update";
import { ProjectModel } from "@/database/mongodb/models/project";
import { TaskModel } from "@/database/mongodb/models/task";
import { UserModel } from "@/database/mongodb/models/user";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";
import { getManagerTeamUserIds } from "@/features/dashboard/team-scope";
import { missedTaskDeadline, taskDeadline } from "@/features/tasks/deadline";
import { matchTaskToProject } from "@/features/tasks/project-match";
import { isInfoRequestTask, taskHasLinkedRepo } from "@/features/tasks/proof-policy";
import type { TaskBoardCard, TaskBoardData, TaskBoardStats } from "@/features/tasks/board-types";
import { formatIndiaDateKey } from "@/shared/lib/india-time";

/** Open statuses always on the board; CLOSED tasks only show when finished this month. */
const OPEN_STATUSES = ["PENDING", "REJECTED", "IN_PROGRESS", "COMPLETED"] as const;

function istMonthStart(now = new Date()) {
  const monthKey = formatIndiaDateKey(now).slice(0, 7);
  return { monthKey, start: new Date(`${monthKey}-01T00:00:00+05:30`) };
}

/**
 * Everyone sees every open task so the whole team knows who is working on what.
 * Only the assignee can start or close a task (enforced again in updateTaskStatus);
 * the super admin can also close any task. Cards that belong to the viewer
 * (own tasks, or a manager's team) are flagged so the UI pins them to the top.
 */
export async function getTaskBoardData(session: AuthenticatedSession): Promise<TaskBoardData> {
  await connectDb();
  const role = session.user.role;
  const { monthKey, start: monthStart } = istMonthStart();
  const [tasks, users, projects, teamIds] = await Promise.all([
    TaskModel.find(
      { $or: [{ status: { $in: OPEN_STATUSES } }, { status: "CLOSED", $or: [{ completedAt: { $gte: monthStart } }, { reviewedAt: { $gte: monthStart } }] }] },
      { comments: 0, "aiVerification.commits": 0, "aiVerification.urlsChecked": 0, "aiVerification.findings": 0, "aiVerification.flags": 0 },
    ).sort({ updatedAt: -1 }).limit(1500).lean(),
    UserModel.find({}, { fullName: 1, profilePhotoUrl: 1 }).lean(),
    ProjectModel.find({ archivedAt: null }, { name: 1, clientName: 1, repositoryUrls: 1, assignedUserIds: 1 }).lean(),
    role === "MANAGER" ? getManagerTeamUserIds(session.user.id) : Promise.resolve([] as string[]),
  ]);

  const userMap = new Map(users.map((user) => [String(user._id), { name: user.fullName, photo: (user as { profilePhotoUrl?: string }).profilePhotoUrl ?? "" }]));
  const projectRows = projects.map((project) => ({
    id: String(project._id),
    name: project.name,
    clientName: project.clientName ?? "",
    repositoryUrls: project.repositoryUrls ?? [],
    assignedUserIds: (project.assignedUserIds ?? []).map(String),
  }));
  const team = new Set(teamIds);

  const cards: TaskBoardCard[] = tasks.map((task) => {
    const assignedUserId = String(task.assignedUserId);
    const isMine = assignedUserId === session.user.id;
    const ownProjects = projectRows.filter((project) => project.assignedUserIds.includes(assignedUserId));
    const project = matchTaskToProject(task, ownProjects) ?? matchTaskToProject(task, projectRows);
    const deadline = taskDeadline(task);
    return {
      id: String(task._id),
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority ?? "MEDIUM",
      labels: task.labels ?? [],
      checklist: (task.checklist ?? []).filter((item) => item.title).map((item) => ({ title: item.title, completed: Boolean(item.completed) })),
      attachments: (task.attachments ?? []).filter((item) => item.url).map((item) => ({ name: item.name, url: item.url })),
      assignedUserId,
      assignedUserName: userMap.get(assignedUserId)?.name ?? "Unassigned",
      assignedUserPhotoUrl: userMap.get(assignedUserId)?.photo ?? "",
      assignedByName: userMap.get(String(task.assignedByUserId))?.name ?? "Unknown",
      projectName: project?.name ?? "",
      dueDate: task.dueDate,
      deadlineAt: deadline?.toISOString() ?? "",
      isOverdue: missedTaskDeadline(task),
      updatedAt: task.updatedAt instanceof Date ? task.updatedAt.toISOString() : "",
      isMine,
      isTeam: !isMine && team.has(assignedUserId),
      canChangeStatus: isMine && (task.status === "PENDING" || task.status === "REJECTED" || task.status === "IN_PROGRESS"),
      hasLinkedRepo: isMine ? taskHasLinkedRepo(task, ownProjects) : true,
      isInfoTask: isInfoRequestTask(task),
      completedAt: task.completedAt instanceof Date ? task.completedAt.toISOString() : "",
      completionNote: task.completionNote ?? "",
      proofUrls: task.proofUrls ?? [],
      verificationStatus: task.aiVerification?.status ?? "",
      verificationSummary: task.aiVerification?.summary ?? "",
    };
  });

  const stats = await getBoardStats(session, role, team, monthKey, monthStart, cards);

  return {
    viewerId: session.user.id,
    viewerRole: role,
    canCloseAny: role === "SUPER_ADMIN",
    canReview: role === "SUPER_ADMIN" || role === "MANAGER",
    cards,
    stats,
  };
}

/**
 * Stats follow the viewer's scope: an employee sees only their own numbers,
 * a manager sees their team and themselves, the super admin sees everyone.
 */
async function getBoardStats(session: AuthenticatedSession, role: string, team: Set<string>, monthKey: string, monthStart: Date, cards: TaskBoardCard[]): Promise<TaskBoardStats> {
  const scope: TaskBoardStats["scope"] = role === "SUPER_ADMIN" ? "company" : role === "MANAGER" ? "team" : "me";
  const inScope = (userId: string) => scope === "company" || userId === session.user.id || (scope === "team" && team.has(userId));
  const userFilter = scope === "company" ? {} : { assignedUserId: { $in: [session.user.id, ...team] } };
  const dsrFilter = scope === "company" ? {} : { userId: { $in: [session.user.id, ...team] } };

  const [assignedThisMonth, closedThisMonth, dsrThisMonth] = await Promise.all([
    TaskModel.countDocuments({ ...userFilter, createdAt: { $gte: monthStart } }),
    TaskModel.find({ ...userFilter, status: "CLOSED", $or: [{ completedAt: { $gte: monthStart } }, { reviewedAt: { $gte: monthStart } }] }, { dueDate: 1, deadlineAt: 1, completedAt: 1, deadlineMissedAt: 1, status: 1 }).lean(),
    DailyUpdateModel.countDocuments({ ...dsrFilter, workDate: { $gte: `${monthKey}-01`, $lte: `${monthKey}-31` } }),
  ]);

  const mine = cards.filter((card) => inScope(card.assignedUserId));
  const open = mine.filter((card) => card.status === "PENDING" || card.status === "REJECTED" || card.status === "IN_PROGRESS");
  const onTime = closedThisMonth.filter((task) => !missedTaskDeadline(task)).length;
  const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(monthStart);

  return {
    scope,
    monthLabel,
    doneThisMonth: closedThisMonth.length,
    assignedThisMonth,
    remaining: open.length,
    inProgress: open.filter((card) => card.status === "IN_PROGRESS").length,
    inReview: mine.filter((card) => card.status === "COMPLETED").length,
    overdue: open.filter((card) => card.isOverdue).length,
    sentBack: open.filter((card) => card.status === "REJECTED").length,
    onTimeRate: closedThisMonth.length ? Math.round((onTime / closedThisMonth.length) * 100) : null,
    dsrThisMonth,
  };
}
