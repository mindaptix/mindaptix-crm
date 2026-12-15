import "server-only";
import connectDb from "@/database/mongodb/connect";
import { TaskModel } from "@/database/mongodb/models/task";
import { UserModel } from "@/database/mongodb/models/user";
import { createNotification } from "@/features/notifications/service";
import { formatTaskDeadline, isTaskFinished, taskDeadline } from "@/features/tasks/deadline";
import { formatIndiaDateKey } from "@/shared/lib/india-time";
import { DEADLINE_REMINDER_STAGES, HOUR, pickDeadlineStage } from "@/features/notifications/deadline-stage";

/**
 * Sends "deadline is near" reminders (CRM notification + mobile push) to the employee a task is
 * assigned to. Safe to run every 10–15 minutes: each stage is de-duplicated with a sourceKey.
 */
export async function sendTaskDeadlineReminders(now = new Date()) {
  await connectDb();
  const from = new Date(now.getTime() - 24 * HOUR);
  const to = new Date(now.getTime() + 24 * HOUR);
  const dayKeys = [from, now, to].map((date) => formatIndiaDateKey(date));

  const tasks = await TaskModel.find(
    {
      status: { $in: ["PENDING", "IN_PROGRESS"] },
      $or: [{ deadlineAt: { $gte: from, $lte: to } }, { deadlineAt: null, dueDate: { $in: dayKeys } }],
    },
    { title: 1, dueDate: 1, deadlineAt: 1, status: 1, assignedUserId: 1 },
  ).lean();

  const userIds = Array.from(new Set(tasks.map((task) => String(task.assignedUserId ?? "")).filter(Boolean)));
  const activeUsers = new Set(
    (await UserModel.find({ _id: { $in: userIds }, status: "ACTIVE" }, { _id: 1 }).lean()).map((user) => user._id.toString()),
  );

  let sent = 0;
  for (const task of tasks) {
    const userId = String(task.assignedUserId ?? "");
    if (!activeUsers.has(userId) || isTaskFinished(task.status)) continue;
    const deadline = taskDeadline(task);
    if (!deadline) continue;
    const stage = pickDeadlineStage(deadline, now);
    if (!stage) continue;

    const when = formatTaskDeadline(deadline.toISOString());
    const overdue = stage === "overdue";
    const label = DEADLINE_REMINDER_STAGES.find((item) => item.key === stage)?.label ?? "";
    await createNotification({
      recipientUserId: userId,
      type: overdue ? "TASK_OVERDUE" : "DEADLINE_REMINDER",
      title: overdue ? `Task overdue: ${task.title}`.slice(0, 160) : `Deadline ${label}: ${task.title}`.slice(0, 160),
      message: overdue
        ? `"${task.title}" passed its deadline (${when}). Update the status or add a comment.`
        : `"${task.title}" is due ${when}. Finish it or tell your manager if you are blocked.`,
      actionUrl: `/dashboard/tasks?task=${task._id.toString()}`,
      sourceKey: `task-deadline:${task._id.toString()}:${deadline.getTime()}:${stage}`,
    });
    sent += 1;
  }

  return { checked: tasks.length, processed: sent };
}
