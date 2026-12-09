"use server";

import { revalidatePath } from "next/cache";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { TaskModel } from "@/database/mongodb/models/task";
import { UserModel } from "@/database/mongodb/models/user";
import { createNotificationsForUsers } from "@/features/notifications/service";
import { formatTaskDeadline, parseTaskDeadline, taskDeadline } from "@/features/tasks/deadline";

type DelayState = { error?: string; success?: string };

const MAX_EXTENSION_DAYS = 30;

export async function explainTaskDelay(_previous: DelayState, formData: FormData): Promise<DelayState> {
  const session = await getCurrentSession();
  if (!session) return { error: "Please log in again." };

  const taskId = String(formData.get("taskId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const newDate = String(formData.get("newDate") ?? "").trim();
  const newTime = String(formData.get("newTime") ?? "18:00").trim();

  if (reason.length < 10) return { error: "Reason likho (kam se kam 10 letters)." };
  if (reason.length > 500) return { error: "Reason 500 letters se chhota rakho." };
  const newDeadline = parseTaskDeadline(newDate, newTime);
  const now = new Date();
  if (!newDeadline) return { error: "Nayi deadline ki date aur time chuno." };
  if (newDeadline.getTime() <= now.getTime()) return { error: "Nayi deadline aage ki honi chahiye." };
  if (newDeadline.getTime() > now.getTime() + MAX_EXTENSION_DAYS * 86_400_000) return { error: `Nayi deadline ${MAX_EXTENSION_DAYS} din ke andar honi chahiye.` };

  await connectDb();
  const task = await TaskModel.findById(taskId, { title: 1, assignedUserId: 1, status: 1, dueDate: 1, deadlineAt: 1, deadlineMissedAt: 1 }).lean();
  if (!task) return { error: "Task nahi mila." };
  if (task.assignedUserId !== session.user.id) return { error: "Sirf assigned employee hi reason de sakta hai." };
  if (["COMPLETED", "CLOSED", "FAILED"].includes(task.status)) return { error: "Ye task already band hai." };
  const previous = taskDeadline({ dueDate: task.dueDate, deadlineAt: task.deadlineAt });
  if (previous && previous.getTime() > now.getTime()) return { error: "Is task ki deadline abhi nikli nahi hai." };

  const fmt = (d: Date | null) => (d ? formatTaskDeadline(d.toISOString()) : "no deadline");
  await TaskModel.updateOne({ _id: task._id }, {
    $set: {
      deadlineAt: newDeadline,
      dueDate: newDate,
      // Keep the first missed deadline on record for reports.
      ...(task.deadlineMissedAt ? {} : { deadlineMissedAt: previous ?? now }),
    },
    $push: {
      delayExplanations: { userId: session.user.id, userName: session.user.fullName, reason, previousDeadlineAt: previous, newDeadlineAt: newDeadline, createdAt: now },
      comments: {
        userId: session.user.id,
        userName: session.user.fullName.slice(0, 80),
        role: session.user.role,
        message: `Deadline missed (${fmt(previous)}). Reason: ${reason} | New deadline: ${fmt(newDeadline)}`.slice(0, 600),
        createdAt: now,
      },
    },
  });

  const admins = await UserModel.find({ role: "SUPER_ADMIN", status: "ACTIVE" }, { _id: 1 }).lean();
  await createNotificationsForUsers(admins.map((u) => u._id.toString()), {
    actorUserId: session.user.id,
    type: "TASK_COMMENT",
    title: "Task deadline missed",
    message: `${session.user.fullName} missed "${task.title}". Reason: ${reason.slice(0, 160)}. New deadline: ${fmt(newDeadline)}.`,
    actionUrl: "/dashboard/tasks",
    sourceKey: `task-delay:${taskId}:${now.getTime()}`,
  });

  revalidatePath("/dashboard", "layout");
  return { success: "Saved. Nayi deadline set ho gayi." };
}
