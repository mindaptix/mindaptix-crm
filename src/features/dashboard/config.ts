import type { UserRole } from "@/features/auth/lib/rbac";

export type DashboardNavKey =
  | "dashboard"
  | "employees"
  | "projects"
  | "portfolio"
  | "client-pitches"
  | "clients"
  | "meetings"
  | "attendance"
  | "ai-attendance"
  | "leaves"
  | "tasks"
  | "dsr"
  | "reports"
  | "payroll"
  | "salary"
  | "earn-more"
  | "expenses"
  | "payments"
  | "finance"
  | "assets"
  | "regularize"
  | "documents"
  | "alldocs"
  | "announcements"
  | "holidays"
  | "settings";

export type DashboardNavItem = {
  key: DashboardNavKey;
  label: string;
  href: string;
  allowedRoles?: readonly UserRole[];
};

export const DASHBOARD_NAV_ITEMS: DashboardNavItem[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    allowedRoles: ["SUPER_ADMIN", "MANAGER", "EMPLOYEE", "SALES"],
  },
  { key: "employees", label: "Employee Management", href: "/dashboard/employees", allowedRoles: ["SUPER_ADMIN", "MANAGER", "SALES"] },
  { key: "portfolio", label: "Project Portfolio", href: "/dashboard/portfolio", allowedRoles: ["SUPER_ADMIN", "MANAGER"] },
  { key: "client-pitches", label: "Client Pitch Tracker", href: "/dashboard/client-pitches", allowedRoles: ["SUPER_ADMIN", "MANAGER"] },
  { key: "clients", label: "Clients", href: "/dashboard/clients", allowedRoles: ["SUPER_ADMIN"] },
  { key: "meetings", label: "Meetings", href: "/dashboard/meetings", allowedRoles: ["SUPER_ADMIN", "MANAGER"] },
  { key: "projects", label: "Projects", href: "/dashboard/projects", allowedRoles: ["SUPER_ADMIN", "MANAGER", "EMPLOYEE"] },
  { key: "attendance", label: "Attendance", href: "/dashboard/attendance", allowedRoles: ["SUPER_ADMIN", "MANAGER", "EMPLOYEE", "SALES"] },
  { key: "ai-attendance", label: "AI Attendance", href: "/dashboard/ai-attendance", allowedRoles: ["SUPER_ADMIN", "MANAGER"] },
  { key: "leaves", label: "Leaves", href: "/dashboard/leaves", allowedRoles: ["SUPER_ADMIN", "MANAGER", "EMPLOYEE"] },
  { key: "tasks", label: "Tasks", href: "/dashboard/tasks/board", allowedRoles: ["SUPER_ADMIN", "MANAGER", "EMPLOYEE", "SALES"] },
  { key: "dsr", label: "DSR", href: "/dashboard/dsr", allowedRoles: ["SUPER_ADMIN", "MANAGER", "EMPLOYEE"] },
  { key: "reports", label: "Reports", href: "/dashboard/reports", allowedRoles: ["SUPER_ADMIN", "MANAGER"] },
  { key: "payroll", label: "Salaries", href: "/dashboard/payroll", allowedRoles: ["SUPER_ADMIN"] },
  { key: "salary", label: "My Salary", href: "/dashboard/salary", allowedRoles: ["EMPLOYEE"] },
  { key: "earn-more", label: "Earn More", href: "/dashboard/earn-more", allowedRoles: ["SUPER_ADMIN", "EMPLOYEE"] },
  { key: "expenses", label: "Expenses", href: "/dashboard/expenses", allowedRoles: ["SUPER_ADMIN", "MANAGER", "EMPLOYEE"] },
  { key: "payments", label: "Payments & P&L", href: "/dashboard/payments", allowedRoles: ["SUPER_ADMIN"] },
  { key: "assets", label: "Assets", href: "/dashboard/assets", allowedRoles: ["SUPER_ADMIN", "MANAGER", "SALES"] },
  { key: "regularize", label: "Regularize", href: "/dashboard/regularize", allowedRoles: ["SUPER_ADMIN", "EMPLOYEE"] },
  { key: "documents", label: "My Documents", href: "/dashboard/documents", allowedRoles: ["EMPLOYEE", "SALES"] },
  { key: "alldocs", label: "All Documents", href: "/dashboard/alldocs", allowedRoles: ["SUPER_ADMIN", "MANAGER"] },
  { key: "announcements", label: "Announcements", href: "/dashboard/announcements", allowedRoles: ["SUPER_ADMIN", "MANAGER", "EMPLOYEE", "SALES"] },
  { key: "holidays", label: "Holidays", href: "/dashboard/holidays", allowedRoles: ["SUPER_ADMIN", "MANAGER", "EMPLOYEE", "SALES"] },
  { key: "settings", label: "Settings", href: "/dashboard/settings", allowedRoles: ["SUPER_ADMIN", "MANAGER", "EMPLOYEE", "SALES"] },
];

export function getDashboardNavItemsForRole(role: UserRole) {
  return DASHBOARD_NAV_ITEMS.filter((item) => !item.allowedRoles || item.allowedRoles.includes(role));
}

/** Employees land on their task board; leadership and sales land on their dashboard. */
export function getDefaultDashboardHrefForRole(role: UserRole) {
  return role === "EMPLOYEE" ? "/dashboard/tasks/board" : "/dashboard";
}

export function getDisplayRoleLabel(role: UserRole) {
  switch (role) {
    case "SUPER_ADMIN":
      return "Super Admin";
    case "MANAGER":
      return "Admin";
    case "EMPLOYEE":
      return "Employee";
    case "SALES":
      return "Sales";
  }
}
