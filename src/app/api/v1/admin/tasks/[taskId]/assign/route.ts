import { revalidatePath } from "next/cache";
import { isValidObjectId } from "mongoose";
import connectDb from "@/database/mongodb/connect";
import { TaskModel } from "@/database/mongodb/models/task";
import { UserModel } from "@/database/mongodb/models/user";
import { jsonOk, jsonError } from "@/app/api/v1/_lib/http";
import { createNotificationsForUsers } from "@/features/notifications/service";
import { adminError, requireAdmin } from "../../../_lib";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/admin/tasks/:id/assign  body: { assignedUserId, note? }
 * Moves an open task to another active user. Status and deadline stay as they are.
 */
export async function POST(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  try {
    const session = await requireAdmin();
    const { taskId } = await params;
    const body = await request.json().catch(() => ({})) as { assignedUserId?: string; note?: string };
    const assignedUserId = String(body.assignedUserId ?? "").trim();
    const note = String(body.note ?? "").trim().slice(0, 500);
    if (!isValidObjectId(taskId) || !isValidObjectId(assignedUserId)) return jsonError(400, { error: "taskId and assignedUserId must be valid ids." });

    await connectDb();
    const [task, assignee] = await Promise.all([
      TaskModel.findById(taskId).lean(),
      UserModel.findOne({ _id: assignedUserId, status: "ACTIVE" }, { fullName: 1 }).lean(),
    ]);
    if (!task) return jsonError(404, { error: "Task not found." });
    if (!assignee) return jsonError(400, { error: "assignedUserId must belong to an active user." });
    if (!["PENDING", "IN_PROGRESS", "REJECTED"].includes(task.status)) return jsonError(400, { error: `Only open tasks can be reassigned (this one is ${task.status}).` });
    if (task.assignedUserId === assignedUserId) return jsonOk({ id: taskId, assignedUserId, changed: false });

    const now = new Date();
    const message = `Reassigned to ${assignee.fullName} by ${session.user.fullName}.${note ? ` ${note}` : ""}`;
    await TaskModel.findByIdAndUpdate(taskId, {
      assignedUserId,
      $push: { comments: { userId: session.user.id, userName: session.user.fullName, role: session.user.role, message, createdAt: now } },
    });
    await createNotificationsForUsers([assignedUserId], {
      actorUserId: session.user.id,
      type: "TASK_ASSIGNED",
      title: "Task assigned to you",
      message: `"${task.title}" was assigned to you by ${session.user.fullName}.`,
      actionUrl: "/dashboard/tasks",
      sourceKey: `task-reassign:${taskId}:${assignedUserId}:${now.getTime()}`,
    });
    revalidatePath("/dashboard/tasks");
    revalidatePath("/dashboard");
    return jsonOk({ id: taskId, previousAssignedUserId: task.assignedUserId, assignedUserId, changed: true });
  } catch (error) {
    return adminError(error);
  }
}
