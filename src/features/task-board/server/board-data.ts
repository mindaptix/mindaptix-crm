import "server-only";
import connectDb from "@/database/mongodb/connect";
import { TaskModel } from "@/database/mongodb/models/task";
import { UserModel } from "@/database/mongodb/models/user";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";
import { taskDeadline } from "@/features/tasks/deadline";
import { taskHasLinkedRepoFor } from "@/features/tasks/server/proof-policy";

export type BoardColumnKey = "BACKLOG" | "IN_PROGRESS" | "REVIEW" | "DONE";

export type BoardTask = {
  id: string;
  title: string;
  description: string;
  status: string;
  column: BoardColumnKey;
  priority: string;
  labels: string[];
  assignee: { id: string; name: string; photo: string };
  assignedBy: string;
  deadlineAt: string | null;
  overdue: boolean;
  isMine: boolean;
  hasLinkedRepo: boolean;
  checklist: { title: string; completed: boolean }[];
  comments: { userName: string; message: string; createdAt: string }[];
  attachments: { name: string; url: string }[];
  completionNote: string;
  updatedAt: string | null;
};

export type BoardData = {
  viewer: { id: string; name: string; role: string; canReview: boolean; canClose: boolean };
  people: { id: string; name: string }[];
  tasks: BoardTask[];
};

const DONE_WINDOW_DAYS = 7;

function columnFor(status: string): BoardColumnKey {
  if (status === "IN_PROGRESS") return "IN_PROGRESS";
  if (status === "COMPLETED") return "REVIEW";
  if (status === "CLOSED") return "DONE";
  return "BACKLOG"; // PENDING and REJECTED: nobody is working on it right now
}

/**
 * Everyone sees the whole team's open work (who is on what); permissions to change a task
 * are enforced by the existing server actions (only the assignee can start/close their task).
 */
export async function getTaskBoardData(session: AuthenticatedSession): Promise<BoardData> {
  await connectDb();
  const doneSince = new Date(Date.now() - DONE_WINDOW_DAYS * 86_400_000);
  const tasks = await TaskModel.find(
    {
      $or: [
        { status: { $in: ["PENDING", "IN_PROGRESS", "REJECTED", "COMPLETED"] } },
        { status: "CLOSED", updatedAt: { $gte: doneSince } },
      ],
    },
    {
      title: 1, description: 1, status: 1, priority: 1, labels: 1, assignedUserId: 1, assignedByUserId: 1,
      dueDate: 1, deadlineAt: 1, checklist: 1, comments: 1, attachments: 1, completionNote: 1, updatedAt: 1, createdAt: 1,
    },
  )
    .sort({ deadlineAt: 1, createdAt: -1 })
    .limit(600)
    .lean();

  const userIds = Array.from(new Set(tasks.flatMap((t) => [t.assignedUserId, t.assignedByUserId]).filter(Boolean)));
  const users = await UserModel.find({ _id: { $in: userIds } }, { fullName: 1, profilePhotoUrl: 1, status: 1 }).lean();
  const userById = new Map(users.map((u) => [u._id.toString(), u]));
  const now = Date.now();

  const mine = tasks.filter((t) => t.assignedUserId === session.user.id && t.status !== "CLOSED");
  const repoFlags = new Map<string, boolean>();
  await Promise.all(
    mine.map(async (t) => {
      repoFlags.set(t._id.toString(), await taskHasLinkedRepoFor({ title: t.title, description: t.description ?? "", assignedUserId: t.assignedUserId }).catch(() => false));
    }),
  );

  const boardTasks: BoardTask[] = tasks
    .filter((t) => userById.get(t.assignedUserId)?.status !== "SUSPENDED")
    .map((t) => {
      const id = t._id.toString();
      const deadline = taskDeadline(t);
      const assignee = userById.get(t.assignedUserId);
      const column = columnFor(t.status);
      return {
        id,
        title: t.title,
        description: t.description ?? "",
        status: t.status,
        column,
        priority: t.priority ?? "MEDIUM",
        labels: t.labels ?? [],
        assignee: { id: t.assignedUserId, name: assignee?.fullName ?? "Unassigned", photo: assignee?.profilePhotoUrl ?? "" },
        assignedBy: userById.get(t.assignedByUserId)?.fullName ?? "",
        deadlineAt: deadline ? deadline.toISOString() : null,
        overdue: Boolean(deadline && deadline.getTime() < now && (column === "BACKLOG" || column === "IN_PROGRESS")),
        isMine: t.assignedUserId === session.user.id,
        hasLinkedRepo: repoFlags.get(id) ?? false,
        checklist: (t.checklist ?? []).map((c) => ({ title: c.title, completed: Boolean(c.completed) })),
        comments: (t.comments ?? []).slice(-20).map((c) => ({ userName: c.userName, message: c.message, createdAt: new Date(c.createdAt).toISOString() })),
        attachments: (t.attachments ?? []).map((a) => ({ name: a.name, url: a.url })),
        completionNote: t.completionNote ?? "",
        updatedAt: t.updatedAt ? new Date(t.updatedAt).toISOString() : null,
      };
    });

  const people = Array.from(new Map(boardTasks.map((t) => [t.assignee.id, t.assignee.name])).entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const role = session.user.role;
  return {
    viewer: { id: session.user.id, name: session.user.fullName, role, canReview: role === "SUPER_ADMIN" || role === "MANAGER", canClose: role === "SUPER_ADMIN" },
    people,
    tasks: boardTasks,
  };
}
