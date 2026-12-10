import "server-only";
import connectDb from "@/database/mongodb/connect";
import { ProjectModel } from "@/database/mongodb/models/project";
import { TaskModel } from "@/database/mongodb/models/task";
import { UserModel } from "@/database/mongodb/models/user";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";
import { getManagerTeamUserIds } from "@/features/dashboard/team-scope";
import { missedTaskDeadline, taskDeadline } from "@/features/tasks/deadline";
import { matchTaskToProject } from "@/features/tasks/project-match";
import { isInfoRequestTask, taskHasLinkedRepo } from "@/features/tasks/proof-policy";
import type { TaskBoardCard, TaskBoardData } from "@/features/tasks/board-types";

/** Statuses that sit on the board: not started (or sent back) and actively worked on. */
const BOARD_STATUSES = ["PENDING", "REJECTED", "IN_PROGRESS"] as const;

/**
 * Everyone sees every open task so the whole team knows who is working on what.
 * Only the assignee can start or close a task (enforced again in updateTaskStatus);
 * the super admin can also close any task. Cards that belong to the viewer
 * (own tasks, or a manager's team) are flagged so the UI pins them to the top.
 */
export async function getTaskBoardData(session: AuthenticatedSession): Promise<TaskBoardData> {
  await connectDb();
  const role = session.user.role;
  const [tasks, users, projects, teamIds] = await Promise.all([
    TaskModel.find({ status: { $in: BOARD_STATUSES } }, { comments: 0, aiVerification: 0 }).sort({ updatedAt: -1 }).limit(1000).lean(),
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
      canChangeStatus: isMine,
      hasLinkedRepo: isMine ? taskHasLinkedRepo(task, ownProjects) : true,
      isInfoTask: isInfoRequestTask(task),
    };
  });

  return {
    viewerId: session.user.id,
    viewerRole: role,
    canCloseAny: role === "SUPER_ADMIN",
    cards,
  };
}
