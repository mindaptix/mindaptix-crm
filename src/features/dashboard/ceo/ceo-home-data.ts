import "server-only";
import connectDb from "@/database/mongodb/connect";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";
import { UserModel } from "@/database/mongodb/models/user";
import { ProjectModel } from "@/database/mongodb/models/project";
import { TaskModel } from "@/database/mongodb/models/task";
import { getClientAccountsData, getFinancePageData } from "@/features/finance/page-data";
import { getPaymentsPageData } from "@/features/payments/server/page-data";
import { taskDeadline } from "@/features/tasks/deadline";

const DONE = new Set(["COMPLETED", "CLOSED"]);

/** Business + team numbers for the Super Admin home page. */
export async function getCeoHomeData(session: AuthenticatedSession) {
  if (session.user.role !== "SUPER_ADMIN") throw new Error("Super Admin access required.");
  const [finance, payments, clientAccounts] = await Promise.all([getFinancePageData(session), getPaymentsPageData(session), getClientAccountsData(session)]);
  await connectDb();
  const now = new Date();
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const weekAhead = new Date(now.getTime() + 7 * 86_400_000);
  const [employees, projects, tasks, verifiedTasks] = await Promise.all([
    UserModel.find({ role: { $in: ["EMPLOYEE", "MANAGER", "SALES"] }, status: "ACTIVE" }, { fullName: 1 }).sort({ fullName: 1 }).lean(),
    ProjectModel.find({}, { name: 1, status: 1, dueDate: 1 }).lean(),
    TaskModel.find(
      { $or: [{ status: { $in: ["PENDING", "IN_PROGRESS", "REJECTED"] } }, { deadlineAt: { $gte: since } }, { dueDate: { $gte: since.toISOString().slice(0, 10) } }] },
      { assignedUserId: 1, status: 1, deadlineAt: 1, dueDate: 1 },
    ).lean(),
    // Kryvo results on completion requests from the last 30 days.
    TaskModel.find(
      { aiVerification: { $ne: null }, completedAt: { $gte: since }, status: { $in: ["COMPLETED", "CLOSED", "REJECTED"] } },
      { title: 1, assignedUserId: 1, status: 1, completedAt: 1, "aiVerification.status": 1, "aiVerification.score": 1, "aiVerification.summary": 1, "aiVerification.flags": 1 },
    ).sort({ completedAt: -1 }).limit(300).lean(),
  ]);

  const istToday = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const isToday = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10) === istToday;
  let overdue = 0, dueToday = 0, upcoming = 0, open = 0;
  const team = new Map(employees.map((e) => [String(e._id), { id: String(e._id), name: e.fullName, open: 0, overdue: 0, done30: 0, missed30: 0, total30: 0 }]));
  for (const t of tasks) {
    const d = taskDeadline(t);
    const isOpen = ["PENDING", "IN_PROGRESS", "REJECTED"].includes(t.status);
    const person = team.get(t.assignedUserId);
    if (isOpen) {
      open++;
      if (person) person.open++;
      if (d && d < now) { overdue++; if (person) person.overdue++; }
      else if (d && isToday(d)) dueToday++;
      else if (d && d < weekAhead) upcoming++;
    }
    if (person && d && d >= since && d <= now) {
      person.total30++;
      if (DONE.has(t.status)) person.done30++;
      else person.missed30++;
    }
  }

  const projectCounts = { PLANNING: 0, IN_PROGRESS: 0, ON_HOLD: 0, COMPLETED: 0 } as Record<string, number>;
  for (const p of projects) projectCounts[p.status] = (projectCounts[p.status] ?? 0) + 1;
  const lateProjects = projects.filter((p) => p.status !== "COMPLETED" && p.dueDate && new Date(p.dueDate) < now).map((p) => ({ id: String(p._id), name: p.name }));

  const clientCounts = { ACTIVE: 0, RECENT: 0, PROSPECT: 0, COMPLETED: 0, INACTIVE: 0 } as Record<string, number>;
  for (const c of clientAccounts) clientCounts[c.status] = (clientCounts[c.status] ?? 0) + 1;

  const names = new Map(employees.map((e) => [String(e._id), e.fullName]));
  const verificationCounts = { VERIFIED: 0, NEEDS_REVIEW: 0, SUSPICIOUS: 0, PENDING: 0 } as Record<string, number>;
  for (const t of verifiedTasks) {
    const status = t.aiVerification?.status ?? "PENDING";
    const key = status === "RUNNING" || status === "ERROR" ? "PENDING" : status;
    verificationCounts[key] = (verificationCounts[key] ?? 0) + 1;
  }
  // Flagged requests still waiting for the Super Admin's decision come first.
  const flagged = verifiedTasks
    .filter((t) => t.aiVerification?.status === "SUSPICIOUS" || t.aiVerification?.status === "NEEDS_REVIEW")
    .sort((a, b) => Number(b.status === "COMPLETED") - Number(a.status === "COMPLETED") || Number(b.aiVerification?.status === "SUSPICIOUS") - Number(a.aiVerification?.status === "SUSPICIOUS"))
    .slice(0, 8)
    .map((t) => ({
      id: String(t._id),
      title: t.title,
      person: names.get(t.assignedUserId) ?? "Unknown",
      status: t.aiVerification?.status as "SUSPICIOUS" | "NEEDS_REVIEW",
      score: t.aiVerification?.score ?? null,
      reason: t.aiVerification?.flags?.[0]?.message || t.aiVerification?.summary?.slice(0, 160) || "",
      awaitingDecision: t.status === "COMPLETED",
    }));
  const suspiciousOpen = verifiedTasks.filter((t) => t.status === "COMPLETED" && t.aiVerification?.status === "SUSPICIOUS").length;

  return {
    verification: { counts: verificationCounts, flagged, suspiciousOpen },
    finance: { entries: finance.entries, skydo: finance.skydoInvoices },
    payments: payments.payments,
    projectOptions: payments.projectSuggestions.map((p) => ({ id: p.id, name: p.projectName })),
    clients: clientCounts,
    tasks: { open, overdue, dueToday, upcoming },
    team: [...team.values()].filter((p) => p.open || p.total30).sort((a, b) => b.overdue - a.overdue || a.name.localeCompare(b.name)),
    projects: { counts: projectCounts, late: lateProjects },
  };
}

export type CeoHomeData = Awaited<ReturnType<typeof getCeoHomeData>>;
