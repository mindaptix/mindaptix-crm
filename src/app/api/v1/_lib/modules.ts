import "server-only";
import connectDb from "@/database/mongodb/connect";
import { ProjectModel } from "@/database/mongodb/models/project";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";
import type { UserRole } from "@/features/auth/lib/rbac";
import { getDashboardNavItemsForRole, getDisplayRoleLabel, type DashboardNavKey } from "@/features/dashboard/config";
import { getAdminDashboardOverview, getManagerDashboardOverview } from "@/features/dashboard/roles";
import { getPaymentsPageData } from "@/features/payments/server/page-data";
import { getClientAccountsData, getFinancePageData } from "@/features/finance/page-data";
import { CATEGORY_LABELS, monthlyInr, summarize } from "@/features/finance/calc";
import { buildPaymentRows } from "@/features/payments/payment-rows";
import { getOccupancySnapshot } from "@/features/ai-attendance/server";
import { getDailyPlan } from "@/features/tasks/server/daily-plan";
import { formatIndiaDateKey } from "@/shared/lib/india-time";
import {
  getAllEmployeeDocumentsData,
  getAnnouncementsPageData,
  getAssetsPageData,
  getAttendancePageData,
  getClientsPageData,
  getDashboardOverviewData,
  getDsrPageData,
  getEarnMorePageData,
  getEmployeeDocumentsData,
  getEmployeesPageData,
  getExpensesPageData,
  getHolidayCalendarData,
  getLeaveBalanceData,
  getLeavesPageData,
  getPayrollPageData,
  getProjectsPageData,
  getRegularizationPageData,
  getReportsPageData,
  getSettingsPageData,
  getTasksPageData,
} from "@/features/dashboard/server/page-data";

type Loader = (session: AuthenticatedSession, params: URLSearchParams) => Promise<unknown>;

const LEADERSHIP: readonly UserRole[] = ["SUPER_ADMIN", "MANAGER"];
const isLeader = (session: AuthenticatedSession) => LEADERSHIP.includes(session.user.role);

async function employeeProjects(session: AuthenticatedSession) {
  await connectDb();
  const rows = await ProjectModel.find(
    { assignedUserIds: session.user.id, archivedAt: null },
    { name: 1, summary: 1, status: 1, priority: 1, dueDate: 1, techStack: 1, repositoryUrls: 1 },
  )
    .sort({ name: 1 })
    .lean();
  return {
    mode: "employee",
    projects: rows.map((project) => ({
      id: String(project._id),
      name: project.name,
      summary: project.summary ?? "",
      status: String(project.status ?? ""),
      priority: String((project as { priority?: string }).priority ?? ""),
      dueDate: String((project as { dueDate?: string }).dueDate ?? ""),
      techStack: (project as { techStack?: string[] }).techStack ?? [],
      repositoryUrls: project.repositoryUrls ?? [],
    })),
  };
}

/**
 * Module key → loader. Keys match the web dashboard's navigation keys (src/features/dashboard/config.ts),
 * so each role sees exactly the pages and data it sees on the web.
 */
function readOverviewFilter(params: URLSearchParams) {
  const date = params.get("date");
  const month = params.get("month");
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) return { type: "date", value: date } as const;
  if (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { type: "month", value: month } as const;
  return null;
}

async function leadershipOverview(session: AuthenticatedSession, params: URLSearchParams) {
  const filter = readOverviewFilter(params);
  return session.user.role === "SUPER_ADMIN" ? getAdminDashboardOverview(session, filter) : getManagerDashboardOverview(session, filter);
}

/** Portfolio, meetings and client pitches are executive sections of the leadership overview on the web too. */
const overviewSection = (sectionId: string): Loader => async (session, params) => {
  const overview = await leadershipOverview(session, params);
  return { section: overview.executiveSections?.find((section) => section.id === sectionId) ?? null };
};

/** Same numbers as the web's CEO dashboard on the Payments page (P&L entries + Skydo + manual payments). */
function buildCeoSummary(
  finance: Awaited<ReturnType<typeof getFinancePageData>>,
  payments: Awaited<ReturnType<typeof getPaymentsPageData>>["payments"],
  projects: { id: string; name: string }[],
  activeClients: number,
) {
  const today = formatIndiaDateKey(new Date());
  const s = summarize(finance.entries);
  const rows = buildPaymentRows(finance.skydoInvoices, payments, projects, today);
  const now = new Date();
  const keys = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const totals = new Map(keys.map((k) => [k, 0]));
  for (const r of rows) if (r.kind === "RECEIVED" && totals.has(r.date.slice(0, 7))) totals.set(r.date.slice(0, 7), (totals.get(r.date.slice(0, 7)) ?? 0) + r.amountInr);
  const monthly = keys.map((key) => ({ key, received: Math.round(totals.get(key) ?? 0) }));
  const receivedThisMonth = monthly.at(-1)?.received ?? 0;
  const receivedLastMonth = monthly.at(-2)?.received ?? 0;
  const pending = rows.filter((r) => r.kind === "PENDING").sort((a, b) => a.date.localeCompare(b.date));
  const pendingTotal = pending.reduce((t, r) => t + r.amountInr, 0);
  const since = monthly[6]?.key ?? "";
  const byClient = new Map<string, number>();
  for (const r of rows) if (r.kind === "RECEIVED" && r.date.slice(0, 7) >= since) byClient.set(r.client, (byClient.get(r.client) ?? 0) + r.amountInr);
  const expenseByCategory = new Map<string, number>();
  for (const e of finance.entries) if (e.active && e.kind === "EXPENSE") expenseByCategory.set(e.category, (expenseByCategory.get(e.category) ?? 0) + monthlyInr(e));
  return {
    ...s,
    margin: s.monthlyRevenue ? Math.round((s.net / s.monthlyRevenue) * 100) : 0,
    receivedThisMonth,
    receivedLastMonth,
    toCollect: Math.round(pendingTotal + s.oneTimePending),
    pendingCount: pending.length,
    overdue: pending.filter((r) => r.overdue).map((r) => ({ id: r.id, source: r.source, client: r.client, ref: r.ref, amountInr: Math.round(r.amountInr), date: r.date, estimate: r.estimate })),
    activeClients,
    monthly,
    topClients: [...byClient.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, value]) => ({ name, value: Math.round(value) })),
    revenueByClient: finance.entries
      .filter((e) => e.active && e.kind === "REVENUE" && monthlyInr(e) > 0)
      .map((e) => ({ name: e.name, value: monthlyInr(e), category: CATEGORY_LABELS[e.category] ?? e.category }))
      .sort((a, b) => b.value - a.value),
    expenseSplit: [...expenseByCategory.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
      .map(([category, value]) => ({ name: CATEGORY_LABELS[category as keyof typeof CATEGORY_LABELS] ?? category, value: Math.round(value) })),
    rows: rows.slice(0, 120),
  };
}

const MODULE_LOADERS: Partial<Record<DashboardNavKey | "overview" | "leave-balance" | "daily-plan", Loader>> = {
  dashboard: (session) => getDashboardOverviewData(session),
  overview: leadershipOverview,
  portfolio: overviewSection("projects"),
  meetings: overviewSection("meetings"),
  "client-pitches": overviewSection("leads"),
  employees: (session) => getEmployeesPageData(session),
  projects: (session) => (isLeader(session) ? getProjectsPageData(session).then((data) => ({ mode: "manage", ...data })) : employeeProjects(session)),
  clients: async (session) => {
    const [accounts, linked] = await Promise.all([getClientAccountsData(session), getClientsPageData(session)]);
    return { accounts, ...linked };
  },
  attendance: (session) => getAttendancePageData(session),
  "ai-attendance": async (session) => {
    const [attendance, occupancy] = await Promise.all([getAttendancePageData(session), getOccupancySnapshot()]);
    return { attendance, occupancy, canConfigure: session.user.role === "SUPER_ADMIN" };
  },
  leaves: async (session) => {
    const [data, balances] = await Promise.all([getLeavesPageData(session), getLeaveBalanceData(session)]);
    return { ...data, balances, canApply: !isLeader(session), canReview: isLeader(session) };
  },
  "leave-balance": (session) => getLeaveBalanceData(session),
  tasks: async (session) => ({
    ...(await getTasksPageData(session)),
    canAssign: isLeader(session),
    canManageLifecycle: session.user.role === "SUPER_ADMIN",
  }),
  "daily-plan": (session) => getDailyPlan(session.user.id, formatIndiaDateKey(new Date())),
  dsr: (session) => getDsrPageData(session),
  reports: (session) => getReportsPageData(session),
  payroll: (session) => getPayrollPageData(session).then((data) => ({ ...data, canManage: session.user.role === "SUPER_ADMIN" })),
  salary: (session) => getPayrollPageData(session).then((data) => ({ ...data, canManage: false })),
  "earn-more": (session) => getEarnMorePageData(session),
  expenses: (session) => getExpensesPageData(session),
  payments: async (session) => {
    const [payments, finance, clientAccounts] = await Promise.all([getPaymentsPageData(session), getFinancePageData(session), getClientAccountsData(session)]);
    const projects = payments.projectSuggestions.map((p) => ({ id: p.id, name: p.projectName }));
    const activeClients = clientAccounts.filter((c) => c.status === "ACTIVE" || c.status === "RECENT").length;
    return { payments, finance, activeClients, ceo: buildCeoSummary(finance, payments.payments, projects, activeClients) };
  },
  assets: (session) => getAssetsPageData(session),
  regularize: (session) => getRegularizationPageData(session),
  documents: (session) => getEmployeeDocumentsData(session),
  alldocs: (session) => getAllEmployeeDocumentsData(session),
  announcements: (session) => getAnnouncementsPageData(session),
  holidays: async () => ({ holidays: await getHolidayCalendarData() }),
  settings: (session) => getSettingsPageData(session),
};

/** Extra modules that are not web nav items, with the roles allowed to read them. */
const EXTRA_MODULE_ROLES: Record<string, readonly UserRole[]> = {
  overview: LEADERSHIP,
  "leave-balance": ["SUPER_ADMIN", "MANAGER", "EMPLOYEE", "SALES"],
  "daily-plan": ["EMPLOYEE"],
};

export function canReadModule(role: UserRole, key: string) {
  if (key in EXTRA_MODULE_ROLES) return EXTRA_MODULE_ROLES[key].includes(role);
  return getDashboardNavItemsForRole(role).some((item) => item.key === key);
}

export function getModuleLoader(key: string): Loader | undefined {
  return MODULE_LOADERS[key as keyof typeof MODULE_LOADERS];
}

/** Role-specific navigation for the app, same items and order as the web sidebar. */
export function getNavigationForSession(session: AuthenticatedSession) {
  return {
    role: session.user.role,
    roleLabel: getDisplayRoleLabel(session.user.role),
    items: getDashboardNavItemsForRole(session.user.role)
      .filter((item) => item.key !== "finance" && getModuleLoader(item.key))
      .map((item) => ({ key: item.key, label: item.label })),
  };
}
