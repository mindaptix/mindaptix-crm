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
  const [employees, projects, tasks] = await Promise.all([
    UserModel.find({ role: { $in: ["EMPLOYEE", "MANAGER", "SALES"] }, status: "ACTIVE" }, { fullName: 1 }).sort({ fullName: 1 }).lean(),
    ProjectModel.find({}, { name: 1, status: 1, dueDate: 1 }).lean(),
    TaskModel.find(
      { $or: [{ status: { $in: ["PENDING", "IN_PROGRESS", "REJECTED"] } }, { deadlineAt: { $gte: since } }, { dueDate: { $gte: since.toISOString().slice(0, 10) } }] },
      { assignedUserId: 1, status: 1, deadlineAt: 1, dueDate: 1 },
    ).lean(),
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

  return {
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
