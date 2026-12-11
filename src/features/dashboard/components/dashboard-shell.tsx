"use client";

import type { ReactNode } from "react";
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogoutControl } from "@/features/auth/components/logout-control";
import { subscribeDashboardSync } from "@/features/dashboard/lib/live-sync";
import { EndOfDayBrowserNotifier } from "@/features/notifications/components/end-of-day-browser-notifier";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";
import {
  getDashboardNavItemsForRole,
  getDisplayRoleLabel,
  type DashboardNavItem,
  type DashboardNavKey,
} from "@/features/dashboard/config";

type DashboardShellProps = {
  children: ReactNode;
  session: AuthenticatedSession;
  employeeSessionControl?: ReactNode;
  adminAssistant?: ReactNode;
  announcementPopup?: ReactNode;
};

export function DashboardShell({ children, session, employeeSessionControl, adminAssistant, announcementPopup }: DashboardShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const hasHydrated = useSyncExternalStore(subscribeToHydration, getClientHydrationSnapshot, getServerHydrationSnapshot);
  const navItems = useMemo(() => getDashboardNavItemsForRole(session.user.role), [session.user.role]);
  const lastRefreshAt = useRef(0);
  const routerRef = useRef(router);
  useLayoutEffect(() => {
    routerRef.current = router;
  });
  const desktopSidebarClasses = "lg:sticky lg:top-0 lg:h-screen lg:self-start lg:translate-x-0";
  const activePathname = hasHydrated ? pathname : "";
  const showSidebarOverlay = hasHydrated && isSidebarOpen;
  const refreshDashboardView = useCallback((force = false) => {
    if (typeof document === "undefined" || document.visibilityState !== "visible") {
      return;
    }

    const activeElement = document.activeElement as HTMLElement | null;
    const tagName = activeElement?.tagName?.toLowerCase();
    const isEditing =
      tagName === "input" ||
      tagName === "textarea" ||
      tagName === "select" ||
      activeElement?.isContentEditable === true;

    if (isEditing) {
      return;
    }

    const now = Date.now();
    if (!force && now - lastRefreshAt.current < 1800) {
      return;
    }

    lastRefreshAt.current = now;

    startTransition(() => {
      routerRef.current.refresh();
    });
  }, []);

  useEffect(() => {
    const handleWindowFocus = () => {
      refreshDashboardView();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshDashboardView();
      }
    };

    const unsubscribeDashboardSync = subscribeDashboardSync(() => {
      refreshDashboardView(true);
    });

    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      unsubscribeDashboardSync();
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshDashboardView]);

  return (
    <main className="crm-app relative min-h-screen overflow-x-hidden bg-[var(--background)] text-slate-900 lg:h-screen lg:overflow-hidden">
      <div className="relative flex min-h-screen lg:h-screen">
        <aside
          className={`crm-sidebar fixed inset-y-0 left-0 z-40 flex h-screen w-[264px] flex-col overflow-hidden border-r border-[var(--line)] bg-white px-3 py-3 text-slate-700 shadow-[12px_0_40px_rgba(15,23,42,0.12)] transition duration-300 lg:shadow-none ${desktopSidebarClasses} ${
            isSidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="crm-brand flex shrink-0 items-center gap-2.5 px-2 pb-3 pt-1">
            <div className="overflow-hidden rounded-lg">
              <Image alt="Mindaptix logo" className="h-9 w-9 object-cover object-[center_34%]" height={36} src="/3.png" width={36} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[0.98rem] font-semibold leading-tight text-slate-900">Mindaptix CRM</h2>
              <p className="truncate text-[0.7rem] text-slate-500">{getDisplayRoleLabel(session.user.role)} workspace</p>
            </div>
          </div>

          <nav className="min-h-0 flex-1 overflow-y-auto border-t border-[var(--line)] pr-0.5 pt-2 thin-scrollbar">
            {NAV_GROUPS.map((group) => {
              const groupItems = navItems.filter((item) => group.keys.includes(item.key));
              if (groupItems.length === 0) return null;
              return (
                <div key={group.label ?? "main"} className="mb-1.5">
                  {group.label ? (
                    <p className="mb-0.5 mt-2.5 px-2.5 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-slate-400">
                      {group.label}
                    </p>
                  ) : null}
                  <div className="space-y-px">
                    {groupItems.map((item) => {
                      const active = isItemActive(activePathname, item);
                      const itemLabel = session.user.role === "SALES" && item.key === "employees"
                        ? "Leads"
                        : session.user.role === "EMPLOYEE" && item.key === "tasks"
                          ? "My Work"
                          : item.label;
                      return (
                        <Link
                          aria-current={active ? "page" : undefined}
                          className={`group flex w-full items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[0.875rem] transition-colors duration-100 ${
                            active ? "crm-nav-active bg-[#dcebff] font-semibold text-[#0060c2]" : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                          href={item.href}
                          key={item.key}
                          onClick={() => setIsSidebarOpen(false)}
                        >
                          <span className={`grid h-5 w-5 shrink-0 place-items-center [&_svg]:h-[18px] [&_svg]:w-[18px] ${active ? "text-[#0073ea]" : "text-slate-400 group-hover:text-slate-600"}`}>
                            {getMenuIcon(item.key)}
                          </span>
                          <span className="truncate">{itemLabel}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>

          {employeeSessionControl}

          <div className="crm-account mt-2 shrink-0 rounded-lg border border-[var(--line)] bg-slate-50/70">
            <div className="flex items-center gap-2.5 px-3 pt-3">
              {session.user.profilePhotoUrl ? (
                <Image alt={session.user.fullName} className="h-9 w-9 shrink-0 rounded-full object-cover" height={36} src={session.user.profilePhotoUrl} width={36} />
              ) : (
                <div className="crm-avatar flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0073ea] text-xs font-semibold text-white">
                  {session.user.fullName.trim().split(" ").filter(Boolean).slice(0, 2).map((p: string) => p[0]).join("").toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{session.user.fullName}</p>
                <p className="truncate text-[0.7rem] text-slate-500">{session.user.email}</p>
              </div>
            </div>
            <div className="mt-2.5 border-t border-[var(--line)] px-3 pb-2.5 pt-2">
              <LogoutControl employeePolicy={session.user.role === "EMPLOYEE"} />
            </div>
          </div>
        </aside>

        {showSidebarOverlay ? (
          <button
            aria-label="Close sidebar"
            className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
            onClick={() => setIsSidebarOpen(false)}
            type="button"
          />
        ) : null}

        <section className="relative z-10 flex min-w-0 flex-1 flex-col lg:h-screen lg:overflow-y-auto lg:p-3 lg:pl-3 thin-scrollbar">
          <div className="crm-content min-h-screen shrink-0 bg-white lg:min-h-[calc(100dvh-1.5rem)] lg:rounded-xl lg:border lg:border-[var(--line)] lg:shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-white/95 px-3 py-3 backdrop-blur sm:px-7 lg:rounded-t-xl">
              <div className="flex items-center gap-3">
                <button
                  aria-label="Open sidebar"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-slate-200 bg-white text-slate-700 lg:hidden"
                  onClick={() => setIsSidebarOpen(true)}
                  type="button"
                >
                  <HamburgerIcon />
                </button>
                <div className="min-w-0 flex-1">
                  <ActivePageTitle navItems={navItems} pathname={activePathname} role={session.user.role} />
                </div>
                <div className="hidden shrink-0 items-center gap-2 sm:flex">
                  <TodayBadge />
                </div>
              </div>
            </header>

            {children}
          </div>
        </section>
      </div>
      {adminAssistant}
      {announcementPopup}
      <EndOfDayBrowserNotifier enabled={session.user.role === "EMPLOYEE"} />
    </main>
  );
}

function ActivePageTitle({
  navItems,
  pathname,
  role,
}: {
  navItems: DashboardNavItem[];
  pathname: string;
  role: string;
}) {
  const active = navItems.find((item) => isItemActive(pathname, item));
  if (!active) return null;

  const label = role === "SALES" && active.key === "employees"
    ? "Leads"
    : role === "EMPLOYEE" && active.key === "tasks"
      ? "My Work"
      : active.label;
  const icon = getMenuIcon(active.key);

  return (
    <div className="flex items-center gap-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#dcebff] text-[#0073ea] [&_svg]:h-[18px] [&_svg]:w-[18px]">
        {icon}
      </span>
      <p className="truncate text-lg font-semibold tracking-tight text-slate-900">{label}</p>
    </div>
  );
}

function TodayBadge() {
  const today = new Date();
  const label = today.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return (
    <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-500">
      {label}
    </span>
  );
}

function subscribeToHydration() {
  return () => {};
}

function getClientHydrationSnapshot() {
  return true;
}

function getServerHydrationSnapshot() {
  return false;
}

const NAV_GROUPS: { label: string | null; keys: DashboardNavKey[] }[] = [
  { label: null, keys: ["dashboard"] },
  { label: "People", keys: ["employees", "attendance", "ai-attendance", "leaves", "regularize"] },
  { label: "Sales & Schedule", keys: ["client-pitches", "clients", "meetings"] },
  { label: "Work", keys: ["portfolio", "projects", "tasks", "dsr"] },
  { label: "Finance", keys: ["reports", "payroll", "salary", "earn-more", "expenses", "payments", "finance"] },
  { label: "Resources", keys: ["assets", "documents", "alldocs"] },
  { label: "Communication", keys: ["announcements", "holidays"] },
  { label: "Account", keys: ["settings"] },
];

function isItemActive(pathname: string, item: DashboardNavItem) {
  if (item.href === "/dashboard") {
    return pathname === item.href;
  }
  // Tasks opens on the board, but the table view lives at /dashboard/tasks.
  const base = item.key === "tasks" ? "/dashboard/tasks" : item.href;
  return pathname === base || pathname.startsWith(`${base}/`);
}

function getMenuIcon(key: DashboardNavKey) {
  switch (key) {
    case "dashboard":
      return <GridIcon />;
    case "employees":
      return <UsersIcon />;
    case "portfolio":
    case "projects":
      return <FolderIcon />;
    case "meetings":
    case "attendance":
    case "ai-attendance":
      return <CalendarIcon />;
    case "leaves":
      return <DocumentIcon />;
    case "clients":
    case "client-pitches":
    case "tasks":
      return <BriefcaseIcon />;
    case "dsr":
      return <ReportIcon />;
    case "reports":
    case "finance":
      return <ChartIcon />;
    case "payroll":
    case "salary":
      return <PayrollIcon />;
    case "earn-more":
      return <EarnMoreIcon />;
    case "expenses":
      return <ExpenseIcon />;
    case "payments":
      return <PaymentsIcon />;
    case "assets":
      return <AssetsIcon />;
    case "regularize":
      return <RegularizeIcon />;
    case "documents":
    case "alldocs":
      return <DocumentsIcon />;
    case "announcements":
      return <MegaphoneIcon />;
    case "holidays":
      return <CalendarIcon />;
    case "settings":
      return <SettingsIcon />;
  }
}

function PaymentsIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <rect height="14" rx="2" stroke="currentColor" strokeWidth="1.8" width="20" x="2" y="5" />
      <path d="M2 10h20" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  );
}

function EarnMoreIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M14.5 8.8c-.5-.55-1.3-.9-2.4-.9-1.45 0-2.4.7-2.4 1.72 0 2.56 4.9 1.1 4.9 4.05 0 1.12-1.06 1.92-2.62 1.92-1.2 0-2.2-.42-2.85-1.1M12 6.3v11.4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  );
}

function AssetsIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <rect height="14" rx="2" stroke="currentColor" strokeWidth="1.8" width="18" x="3" y="3" />
      <path d="M3 9h18M9 21V9" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  );
}

function DocumentsIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke="currentColor" strokeWidth="1.8" />
      <polyline points="14 2 14 8 20 8" stroke="currentColor" strokeWidth="1.8" />
      <line x1="8" x2="16" y1="13" y2="13" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
      <line x1="8" x2="13" y1="17" y2="17" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  );
}

function RegularizeIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <rect height="18" rx="2" stroke="currentColor" strokeWidth="1.8" width="18" x="3" y="4" />
      <path d="M3 10h18M8 2v4M16 2v4M8 15l2 2 4-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function HamburgerIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="22" viewBox="0 0 24 24" width="22">
      <rect height="6.5" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="6.5" x="3.5" y="3.5" />
      <rect height="6.5" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="6.5" x="14" y="3.5" />
      <rect height="6.5" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="6.5" x="3.5" y="14" />
      <rect height="6.5" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="6.5" x="14" y="14" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <circle cx="8" cy="9" r="2.5" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="16" cy="8" r="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M4.2 18c.8-2.1 2.5-3.3 4.7-3.3 2.1 0 4 1.1 4.9 3.3" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
      <path d="M14.2 17.5c.5-1.4 1.6-2.2 3-2.2 1.2 0 2.1.5 2.8 1.6" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <rect height="15" rx="2.2" stroke="currentColor" strokeWidth="1.7" width="18" x="3" y="5.5" />
      <path d="M7.5 3.5v4M16.5 3.5v4M3 10h18" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
      <path d="m9.5 15 1.5 1.5 3.5-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>
  );
}

function DocumentIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M8 3.5h6l4 4V20a.5.5 0 0 1-.5.5h-9A3.5 3.5 0 0 1 5 17V7A3.5 3.5 0 0 1 8.5 3.5H8Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
      <path d="M10 11.5h6M10 15.5h6" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}

function BriefcaseIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M8 6.5V5a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 16 5v1.5" stroke="currentColor" strokeWidth="1.7" />
      <rect height="13" rx="2.2" stroke="currentColor" strokeWidth="1.7" width="18" x="3" y="6.5" />
      <path d="M3 11.5h18" stroke="currentColor" strokeWidth="1.7" />
      <path d="M10 11.5v2h4v-2" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h4l1.6 1.8c.3.4.7.7 1.2.7H18A2.5 2.5 0 0 1 20.5 10v7A2.5 2.5 0 0 1 18 19.5H6A2.5 2.5 0 0 1 3.5 17v-9.5Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
      <path d="M3.5 9.5h17" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function ReportIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M7 4.5h10A1.5 1.5 0 0 1 18.5 6v12A1.5 1.5 0 0 1 17 19.5H7A1.5 1.5 0 0 1 5.5 18V6A1.5 1.5 0 0 1 7 4.5Z" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8.5 9.5h7M8.5 13h7M8.5 16.5H13" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M5 18.5V10.5M10 18.5V6.5M15 18.5V12.5M20 18.5V4.5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
      <path d="m4.5 8.5 4-3 4 2.5 6-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path
        d="M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Zm7.2 3.5.8 1.4-1.8 3.1-1.7-.2a6.8 6.8 0 0 1-1.2.7l-.7 1.6H9.4l-.7-1.6a6.8 6.8 0 0 1-1.2-.7l-1.7.2L4 13.4l.8-1.4a7.4 7.4 0 0 1 0-1.9L4 8.6l1.8-3.1 1.7.2a6.8 6.8 0 0 1 1.2-.7l.7-1.6h5.2l.7 1.6a6.8 6.8 0 0 1 1.2.7l1.7-.2L20 8.6l-.8 1.5a7.4 7.4 0 0 1 0 1.9Z"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.4"
      />
    </svg>
  );
}

function PayrollIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <rect height="14" rx="2.2" stroke="currentColor" strokeWidth="1.7" width="18" x="3" y="5" />
      <path d="M3 9.5h18" stroke="currentColor" strokeWidth="1.7" />
      <path d="M7 13.5h3M14 13.5h3M7 16.5h3" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
      <circle cx="17" cy="16.5" r="1.2" fill="currentColor" />
    </svg>
  );
}

function ExpenseIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v13l-3-2-2 2-2-2-2 2-3-2V5.5Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
      <path d="M9 9h6M9 12.5h4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}

function MegaphoneIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M19 8.5c.8.5 1.5 1.4 1.5 3s-.7 2.5-1.5 3" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
      <path d="M4.5 8.5h3l7-4v15l-7-4h-3a1.5 1.5 0 0 1-1.5-1.5v-4A1.5 1.5 0 0 1 4.5 8.5Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
      <path d="M7.5 16.5v3" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}
