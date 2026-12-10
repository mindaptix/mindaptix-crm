import connectDb from "@/database/mongodb/connect";
import { TaskModel } from "@/database/mongodb/models/task";
import { UserModel } from "@/database/mongodb/models/user";
import { createNotificationsForUsers } from "@/features/notifications/service";
import { missedTaskDeadline, taskDeadline } from "@/features/tasks/deadline";
import { requireSession, jsonError, jsonOk } from "@/app/api/v1/_lib/http";
import { normalizeProofUrls } from "@/features/task-verification/rules";
import { taskNeedsProofLinkFor } from "@/features/tasks/server/proof-policy";
import { completionVerificationFields, scheduleTaskVerification } from "@/features/task-verification/server/verify";

// Kryvo verification runs after the response (next/server `after`) and needs time for GitHub + AI calls.
export const maxDuration = 180;

const EMPLOYEE_ALLOWED_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED"] as const;

export async function PATCH(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const session = await requireSession();
  const { taskId } = await params;

  let body: { status?: string; completionNote?: string; proofUrls?: string[] | string };
  try {
    body = await request.json();
  } catch {
    return jsonError(400, { error: "Invalid JSON body." });
  }

  const status = String(body.status ?? "").trim().toUpperCase();
  if (!EMPLOYEE_ALLOWED_STATUSES.includes(status as (typeof EMPLOYEE_ALLOWED_STATUSES)[number])) {
    return jsonError(400, { error: "Invalid status." });
  }

  await connectDb();
  const task = await TaskModel.findById(taskId).lean();
  if (!task) return jsonError(404, { error: "Task not found." });

  if (task.assignedUserId !== session.user.id) {
    return jsonError(403, { error: "Only the assigned employee can update this task's status." });
  }
  if (task.status === "CLOSED") return jsonError(400, { error: "Accepted tasks cannot be reopened." });
  if (task.status === "FAILED") return jsonError(400, { error: "Failed tasks cannot be reopened by employees." });

  const now = new Date();
  const newlyCompleted = status === "COMPLETED" && task.status !== "COMPLETED";
  const completionNote = String(body.completionNote ?? "").trim().slice(0, 1000);
  const proofUrls = normalizeProofUrls(Array.isArray(body.proofUrls) ? body.proofUrls.map(String).join(" ") : String(body.proofUrls ?? ""));
  if (newlyCompleted && !proofUrls.length && (await taskNeedsProofLinkFor(task))) {
    return jsonError(400, { error: "Add a proof-of-work link (proofUrls): no GitHub repo is linked to this task." });
  }
  await TaskModel.findByIdAndUpdate(taskId, {
    status,
    completedAt: status === "COMPLETED" ? (task.status === "COMPLETED" ? task.completedAt ?? now : now) : null,
    ...(missedTaskDeadline(task, now) ? { deadlineMissedAt: task.deadlineMissedAt ?? taskDeadline(task) } : {}),
    ...(newlyCompleted ? { completionNote, proofUrls, ...(await completionVerificationFields().catch(() => ({}))) } : {}),
  });
  if (newlyCompleted) scheduleTaskVerification(taskId);

  if (status === "COMPLETED" && task.status !== "COMPLETED") {
    const approvers = await UserModel.find({ role: "SUPER_ADMIN", status: "ACTIVE" }, { _id: 1 }).lean();
    await createNotificationsForUsers(approvers.map((u) => u._id.toString()), {
      actorUserId: session.user.id,
      type: "TASK_COMMENT",
      title: "Task closure requested",
      message: `${session.user.fullName} requested closure of "${task.title}". Review and approve closure to allow normal logout.`,
      actionUrl: "/dashboard/tasks",
      sourceKey: `task-status:${taskId}:${status}:${Date.now()}`,
    });
  }

  return jsonOk({ ok: true });
}

