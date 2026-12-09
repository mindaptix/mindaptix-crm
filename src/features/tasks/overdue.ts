import "server-only";
import connectDb from "@/database/mongodb/connect";
import { TaskModel } from "@/database/mongodb/models/task";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";
import { taskDeadline } from "@/features/tasks/deadline";

export type OverdueTaskForGate = { id: string; title: string; deadlineAt: string; timesExtended: number };

// Tasks overdue for longer than this are treated as stale backlog and stay in the task list only,
// so a long-forgotten backlog doesn't lock someone out.
const GATE_WINDOW_DAYS = 14;

/** Open tasks of this user whose current deadline passed in the last GATE_WINDOW_DAYS. The Super Admin is never gated. */
export async function getOverdueTasksNeedingReason(session: AuthenticatedSession, now = new Date()): Promise<OverdueTaskForGate[]> {
  if (session.user.role === "SUPER_ADMIN" || session.impersonator) return [];
  await connectDb();
  const tasks = await TaskModel.find(
    { assignedUserId: session.user.id, status: { $nin: ["COMPLETED", "CLOSED", "FAILED"] } },
    { title: 1, dueDate: 1, deadlineAt: 1, delayExplanations: 1 },
  ).sort({ deadlineAt: 1 }).limit(200).lean();
  return tasks
    .map((t) => ({ t, deadline: taskDeadline({ dueDate: t.dueDate, deadlineAt: t.deadlineAt }) }))
    .filter(({ deadline }) => deadline && deadline.getTime() < now.getTime() && deadline.getTime() > now.getTime() - GATE_WINDOW_DAYS * 86_400_000)
    .slice(0, 20)
    .map(({ t, deadline }) => ({ id: t._id.toString(), title: t.title, deadlineAt: deadline!.toISOString(), timesExtended: t.delayExplanations?.length ?? 0 }));
}
