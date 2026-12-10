"use server";

import { revalidatePath } from "next/cache";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { createNotificationsForUsers } from "@/features/notifications/service";
import { NotificationModel } from "@/database/mongodb/models/notification";
import { TASK_LABELS, TASK_PRIORITIES, TaskModel, type TaskLabel, type TaskPriority } from "@/database/mongodb/models/task";
import { TASK_DESCRIPTION_MAX_LENGTH } from "@/features/tasks/constants";
import { UserModel } from "@/database/mongodb/models/user";
import { saveTaskAttachments } from "@/shared/storage/uploads/work-attachments";
import { formatIndiaDateKey } from "@/shared/lib/india-time";

import { parseTaskDeadline, taskDeadline, missedTaskDeadline } from "@/features/tasks/deadline";
import { normalizeProofUrls } from "@/features/task-verification/rules";
import { taskNeedsProofLinkFor } from "@/features/tasks/server/proof-policy";
import { completionVerificationFields, scheduleTaskVerification } from "@/features/task-verification/server/verify";

const EMPLOYEE_ALLOWED_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED"] as const;

type TaskState = {
  error?: string;
  success?: string;
  values?: {
    title?: string;
    description?: string;
    assignedUserId?: string;
    dueDate?: string;
    dueTime?: string;
    priority?: TaskPriority;
    labels?: string[];
  };
};

export async function createTask(_previousState: TaskState, formData: FormData): Promise<TaskState> {
  const session = await getCurrentSession();

  if (!session || !["EMPLOYEE", "MANAGER", "SUPER_ADMIN"].includes(session.user.role)) {
    return { error: "Only admin can assign tasks." };
  }

  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const selfTask = session.user.role === "EMPLOYEE";
  const workDate = formatIndiaDateKey(new Date());
  const assignedUserId = selfTask ? session.user.id : String(formData.get("assignedUserId") ?? "").trim();
  const dueDate = String(formData.get("dueDate") || formatIndiaDateKey(new Date(Date.now() + 86_400_000))).trim();
  const dueTime = String(formData.get("dueTime") || "23:59").trim();
  const deadlineAt = parseTaskDeadline(dueDate, dueTime);
  const priority = String(formData.get("priority") ?? "MEDIUM");
  const labels = formData
    .getAll("labels")
    .map((value) => String(value).trim().toUpperCase())
    .filter((value): value is TaskLabel => TASK_LABELS.includes(value as TaskLabel));
  const attachmentFiles = formData
    .getAll("attachments")
    .filter((value): value is File => value instanceof File && value.size > 0);

  if (title.length < 3 || title.length > 160) {
    return { error: "Task title must be between 3 and 160 characters.", values: { title, description, assignedUserId, dueDate, dueTime, priority: "MEDIUM", labels } };
  }
  if (description.length < 6 || description.length > TASK_DESCRIPTION_MAX_LENGTH) {
    return { error: `Description must be between 6 and ${TASK_DESCRIPTION_MAX_LENGTH.toLocaleString("en-IN")} characters.`, values: { title, description, assignedUserId, dueDate, dueTime, priority: "MEDIUM", labels } };
  }
  if (!assignedUserId) {
    return { error: "Select the employee this task is for.", values: { title, description, assignedUserId, dueDate, dueTime, priority: "MEDIUM", labels } };
  }
  if (!deadlineAt || deadlineAt.getTime() <= Date.now()) {
    return {
      error: "Choose a future deadline in IST. If you select today, choose a time later than the current time.",
      values: { title, description, assignedUserId, dueDate, dueTime, priority: "MEDIUM", labels },
    };
  }
  if (!TASK_PRIORITIES.includes(priority as TaskPriority)) return { error: "Select a valid priority.", values: { title, description, assignedUserId, dueDate, dueTime, priority: "MEDIUM", labels } };

  await connectDb();

  const employee = await UserModel.findById(assignedUserId, { role: 1, fullName: 1 }).lean();

  const TASK_ASSIGNABLE_ROLES = ["EMPLOYEE", "SALES", "MANAGER", "SUPER_ADMIN"] as const;
  if (!employee || !TASK_ASSIGNABLE_ROLES.includes(employee.role as (typeof TASK_ASSIGNABLE_ROLES)[number])) {
    return { error: "Please select a valid employee, sales user, admin, or super admin to assign this task.", values: { title, description, assignedUserId, dueDate, dueTime } };
  }

  const attachments = await saveTaskAttachments(attachmentFiles);

  const createdTask = await TaskModel.create({
    title,
    description,
    assignedUserId,
    assignedByUserId: session.user.id,
    workDate,
    dueDate,
    deadlineAt,
    priority: priority as TaskPriority,
    labels,
    attachments,
  });

  await createNotificationsForUsers([assignedUserId], {
    actorUserId: session.user.id,
    type: "TASK_ASSIGNED",
    title: "New task assigned",
    message: `${title} was assigned with ${priority.toLowerCase()} priority and due on ${dueDate} at ${dueTime} IST.`,
    actionUrl: "/dashboard/tasks",
    sourceKey: `task-assigned:${createdTask._id.toString()}`,
  });

  revalidatePath("/dashboard/tasks");
  revalidatePath("/dashboard/attendance");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");

  return { success: "Task assigned successfully." };
}

/** A problem the employee can fix. Returned as a message, because Next.js hides thrown messages in production. */
class TaskUpdateError extends Error {}

export type TaskStatusResult = { ok: true } | { ok: false; error: string };

/**
 * Returns the error instead of throwing it: a server action's thrown message is replaced by a generic
 * "server error" in production builds, so employees never saw why their update was refused.
 */
export async function updateTaskStatus(formData: FormData): Promise<TaskStatusResult> {
  try {
    await applyTaskStatus(formData);
    return { ok: true };
  } catch (error) {
    if (error instanceof TaskUpdateError) return { ok: false, error: error.message };
    console.error("[updateTaskStatus]", error);
    return { ok: false, error: "Could not update the task. Please try again." };
  }
}

async function applyTaskStatus(formData: FormData) {
  const session = await getCurrentSession();

  if (!session) {
    throw new TaskUpdateError("Authentication required.");
  }

  const taskId = String(formData.get("taskId") ?? "");
  const status = String(formData.get("status") ?? "");

  if (!taskId || !EMPLOYEE_ALLOWED_STATUSES.includes(status as (typeof EMPLOYEE_ALLOWED_STATUSES)[number])) {
    throw new TaskUpdateError("Invalid task update.");
  }

  await connectDb();

  const task = await TaskModel.findById(taskId).lean();

  if (!task) {
    throw new TaskUpdateError("Task not found.");
  }

  if (task.assignedUserId !== session.user.id) {
    throw new TaskUpdateError("Only the assigned employee can update this task's status.");
  }

  if (task.status === "CLOSED") throw new TaskUpdateError("Accepted tasks cannot be reopened.");
  if (task.status === "FAILED") throw new TaskUpdateError("Failed tasks cannot be reopened by employees.");
  const now = new Date();
  const newlyCompleted = status === "COMPLETED" && task.status !== "COMPLETED";
  const completionNote = String(formData.get("completionNote") ?? "").trim().slice(0, 1000);
  const proofUrls = normalizeProofUrls(String(formData.get("proofUrls") ?? ""));
  const screenshot = formData.get("proofScreenshot");
  const screenshotFiles = screenshot instanceof File && screenshot.size > 0 ? [screenshot] : [];
  if (screenshotFiles.length && (!screenshotFiles[0].type.startsWith("image/") || screenshotFiles[0].size > 5 * 1024 * 1024)) throw new TaskUpdateError("Screenshot must be an image under 5 MB.");
  if (newlyCompleted && !proofUrls.length && !screenshotFiles.length && (await taskNeedsProofLinkFor(task))) {
    throw new TaskUpdateError("Add a proof-of-work link or screenshot (no GitHub repo is linked to this task). Open the task on the Tasks board to add it.");
  }
  const proofAttachments = newlyCompleted ? await saveTaskAttachments(screenshotFiles) : [];
  await TaskModel.findByIdAndUpdate(taskId, {
    ...(proofAttachments.length ? { $push: { attachments: { $each: proofAttachments } } } : {}),
    status,
    completedAt: status === "COMPLETED" ? (task.status === "COMPLETED" ? task.completedAt ?? now : now) : null,
    ...(missedTaskDeadline(task, now) ? { deadlineMissedAt: task.deadlineMissedAt ?? taskDeadline(task) } : {}),
    ...(newlyCompleted ? { completionNote, proofUrls, ...(await completionVerificationFields().catch(() => ({}))) } : {}),
  });
  if (newlyCompleted) scheduleTaskVerification(taskId);

  // Closure requests go to the only role authorized to approve them,
  // including employee-created daily tasks and manager-assigned tasks.
  if (status === "COMPLETED" && task.status !== "COMPLETED") {
    const approvers = await UserModel.find({ role: "SUPER_ADMIN", status: "ACTIVE" }, { _id: 1 }).lean();
    await createNotificationsForUsers(approvers.map((user) => user._id.toString()), {
      actorUserId: session.user.id,
      type: "TASK_COMMENT",
      title: "Task closure requested",
      message: `${session.user.fullName} requested closure of "${task.title}". Review and approve closure to allow normal logout.`,
      actionUrl: "/dashboard/tasks",
      sourceKey: `task-status:${taskId}:${status}:${Date.now()}`,
    });
  }

  revalidatePath("/dashboard/tasks");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");
}

export async function reviewTask(formData: FormData) {
  const session = await getCurrentSession();

  if (!session || (session.user.role !== "SUPER_ADMIN" && session.user.role !== "MANAGER")) {
    throw new Error("Only admins can review tasks.");
  }

  const taskId = String(formData.get("taskId") ?? "");
  const action = String(formData.get("action") ?? "");

  if (!taskId || (action !== "ACCEPT" && action !== "REJECT")) {
    throw new Error("Invalid review action.");
  }

  await connectDb();

  const task = await TaskModel.findById(taskId).lean();

  if (!task) {
    throw new Error("Task not found.");
  }

  if (task.status !== "COMPLETED") {
    throw new Error("Only completed tasks can be reviewed.");
  }

  const newStatus = action === "ACCEPT" ? "CLOSED" : "REJECTED";
  if (action === "ACCEPT" && session.user.role !== "SUPER_ADMIN") throw new Error("Only the Super Admin can close tasks.");

  await TaskModel.findByIdAndUpdate(taskId, {
    status: newStatus,
    reviewedAt: new Date(),
    ...(missedTaskDeadline(task) ? { deadlineMissedAt: task.deadlineMissedAt ?? taskDeadline(task) } : {}),
  });

  const notifTitle = action === "ACCEPT" ? "Task accepted" : "Task rejected";
  const notifMessage =
    action === "ACCEPT"
      ? `Your task "${task.title}" has been accepted and closed.`
      : `Your task "${task.title}" was rejected. Please review and resubmit.`;

  await createNotificationsForUsers([task.assignedUserId], {
    actorUserId: session.user.id,
    type: "TASK_COMMENT",
    title: notifTitle,
    message: notifMessage,
    actionUrl: "/dashboard/tasks",
    sourceKey: `task-review:${taskId}:${newStatus}:${Date.now()}`,
  });

  revalidatePath("/dashboard/tasks");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");
}

export async function closeTask(formData: FormData): Promise<{ error?: string }> {
  const session = await getCurrentSession();
  if (!session || session.user.role !== "SUPER_ADMIN") return { error: "Only the super admin can close tasks." };
  const taskId = String(formData.get("taskId") ?? "").trim();
  if (!taskId) return { error: "Task ID is required." };

  await connectDb();
  const task = await TaskModel.findById(taskId).lean();
  if (!task) return { error: "Task not found." };
  if (task.status === "CLOSED") return {};

  const closedAt = new Date();
  await TaskModel.findByIdAndUpdate(taskId, {
    status: "CLOSED",
    completedAt: task.completedAt ?? closedAt,
    reviewedAt: closedAt,
    ...(missedTaskDeadline(task, closedAt) ? { deadlineMissedAt: task.deadlineMissedAt ?? taskDeadline(task) } : {}),
  });
  if (task.assignedUserId !== session.user.id) {
    await createNotificationsForUsers([task.assignedUserId], {
      actorUserId: session.user.id,
      type: "TASK_COMMENT",
      title: "Task closed",
      message: `"${task.title}" was closed by the super admin because it is no longer required.`,
      actionUrl: "/dashboard/tasks",
      sourceKey: `task-closed:${taskId}:${closedAt.getTime()}`,
    });
  }
  revalidatePath("/dashboard/tasks");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");
  return {};
}

export async function deleteTask(formData: FormData): Promise<{ error?: string }> {
  const session = await getCurrentSession();

  if (!session || session.user.role !== "SUPER_ADMIN") {
    return { error: "Only the super admin can delete tasks." };
  }

  const taskId = String(formData.get("taskId") ?? "").trim();
  if (!taskId) return { error: "Task ID is required." };

  await connectDb();

  const task = await TaskModel.findById(taskId, { _id: 1 }).lean();
  if (!task) return { error: "Task not found." };

  await Promise.all([
    TaskModel.findByIdAndDelete(taskId),
    NotificationModel.deleteMany({ sourceKey: { $regex: `^task-assigned:${taskId}` } }),
  ]);

  revalidatePath("/dashboard/tasks");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");

  return {};
}

export async function addTaskComment(formData: FormData) {
  const session = await getCurrentSession();

  if (!session) {
    throw new Error("Authentication required.");
  }

  const taskId = String(formData.get("taskId") ?? "");
  const message = String(formData.get("message") ?? "").trim();

  if (!taskId || message.length < 2) {
    throw new Error("Comment message is too short.");
  }

  await connectDb();

  const task = await TaskModel.findById(taskId).lean();

  if (!task) {
    throw new Error("Task not found.");
  }

  const canAccess =
    session.user.role === "SUPER_ADMIN" ||
    session.user.role === "MANAGER" ||
    task.assignedUserId === session.user.id ||
    task.assignedByUserId === session.user.id;

  if (!canAccess) {
    throw new Error("You cannot comment on this task.");
  }

  await TaskModel.findByIdAndUpdate(taskId, {
    $push: {
      comments: {
        userId: session.user.id,
        userName: session.user.fullName,
        role: session.user.role,
        message,
        createdAt: new Date(),
      },
    },
  });

  const recipients = [task.assignedUserId, task.assignedByUserId].filter((userId) => userId !== session.user.id);
  await createNotificationsForUsers(recipients, {
    actorUserId: session.user.id,
    type: "TASK_COMMENT",
    title: "New task comment",
    message: `${session.user.fullName} added an update on ${task.title}.`,
    actionUrl: "/dashboard/tasks",
  });

  revalidatePath("/dashboard/tasks");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");
}
