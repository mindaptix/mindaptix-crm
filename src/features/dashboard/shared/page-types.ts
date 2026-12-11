import type { DashboardNavKey } from "@/features/dashboard/config";

export type DashboardPageKey = Exclude<DashboardNavKey, "dashboard">;

const DASHBOARD_PAGE_KEYS: DashboardPageKey[] = ["employees", "projects", "attendance", "leaves", "tasks", "dsr", "reports", "payroll", "salary", "earn-more", "expenses", "payments", "finance", "assets", "regularize", "documents", "alldocs", "announcements", "holidays", "clients", "settings"];

export function isDashboardPageKey(value: string): value is DashboardPageKey {
  return value === "ai-attendance" || DASHBOARD_PAGE_KEYS.includes(value as DashboardPageKey);
}
