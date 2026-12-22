import { revalidatePath } from "next/cache";
import connectDb from "@/database/mongodb/connect";
import { NotificationModel } from "@/database/mongodb/models/notification";
import { TaskModel } from "@/database/mongodb/models/task";
import { jsonOk, jsonError } from "@/app/api/v1/_lib/http";
import { missedTaskDeadline, taskDeadline } from "@/features/tasks/deadline";
import { createNotificationsForUsers } from "@/features/notifications/service";
import { adminError, requireAdmin } from "../../_lib";

export const dynamic = "force-dynamic";
const ADMIN_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED", "CLOSED", "REJECTED", "FAILED"] as const;

/**
 * PATCH /api/v1/admin/tasks/:id  body: { status, note? }
 * CLOSED = accept / close (same as the Accept and Close buttons). REJECTED sends it back to the employee.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  try {
    const session = await requireAdmin();
    const { taskId } = await params;
    const body = await request.json().catch(() => ({})) as { status?: string; note?: string };
    const status = String(body.status ?? "").trim().toUpperCase() as (typeof ADMIN_STATUSES)[number];
    if (!ADMIN_STATUSES.includes(status)) return jsonError(400, { error: `status must be one of ${ADMIN_STATUSES.join(", ")}.` });
    const note = String(body.note ?? "").trim().slice(0, 500);

    await connectDb();
    const task = await TaskModel.findById(taskId).lean();
    if (!task) return jsonError(404, { error: "Task not found." });
    if (task.status === status) return jsonOk({ id: taskId, status, changed: false });

    const now = new Date();
    const finished = status === "CLOSED" || status === "COMPLETED";
    await TaskModel.findByIdAndUpdate(taskId, {
      status,
      completedAt: finished ? task.completedAt ?? now : status === "FAILED" ? task.completedAt ?? null : null,
      ...(status === "CLOSED" || status === "REJECTED" || status === "FAILED" ? { reviewedAt: now } : {}),
      ...(missedTaskDeadline(task, now) ? { deadlineMissedAt: task.deadlineMissedAt ?? taskDeadline(task) } : {}),
      ...(note ? { $push: { comments: { userId: session.user.id, userName: session.user.fullName, role: session.user.role, message: note, createdAt: now } } } : {}),
    });
    if (task.assignedUserId !== session.user.id) {
      await createNotificationsForUsers([task.assignedUserId], {
        actorUserId: session.user.id,
        type: "TASK_COMMENT",
        title: `Task ${status === "CLOSED" ? "closed" : status.toLowerCase().replace("_", " ")}`,
        message: `"${task.title}" was marked ${status.replace("_", " ")} by ${session.user.fullName}.${note ? ` Note: ${note}` : ""}`,
        actionUrl: "/dashboard/tasks",
        sourceKey: `task-admin:${taskId}:${status}:${now.getTime()}`,
      });
    }
    revalidatePath("/dashboard/tasks");
    revalidatePath("/dashboard");
    return jsonOk({ id: taskId, status, previousStatus: task.status, changed: true });
  } catch (error) { return adminError(error); }
}

/** DELETE /api/v1/admin/tasks/:id: permanently deletes a task and its assignment notifications (same as the Delete button). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  try {
    await requireAdmin();
    const { taskId } = await params;
    await connectDb();
    const task = await TaskModel.findById(taskId, { title: 1 }).lean();
    if (!task) return jsonError(404, { error: "Task not found." });
    await Promise.all([
      TaskModel.findByIdAndDelete(taskId),
      NotificationModel.deleteMany({ sourceKey: { $regex: `^task-assigned:${taskId}` } }),
    ]);
    revalidatePath("/dashboard/tasks");
    revalidatePath("/dashboard/reports");
    revalidatePath("/dashboard");
    return jsonOk({ id: taskId, title: task.title, deleted: true });
  } catch (error) { return adminError(error); }
}
