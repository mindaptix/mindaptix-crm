"use client";

import { DashboardTasks } from "@/features/tasks/components/dashboard-tasks";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AssignmentAlertBanner } from "@/features/dashboard/components/assignment-alert-banner";
import type { DashboardOverviewData, EmployeeProjectCard, SummaryCard } from "@/features/dashboard/types";

type EmployeeDashboardOverviewProps = {
  overview: DashboardOverviewData;
  roleBadge?: string;
  userName?: string;
  planner?: ReactNode;
  /** Before check-in the work plan is a blocker, so it goes above everything else. */
  plannerFirst?: boolean;
};

const MAIN_LINKS = [
  { id: "attendance", label: "Attendance", href: "/dashboard/attendance", helper: "Check in / out", icon: <AttendanceIcon /> },
  { id: "tasks", label: "Task board", href: "/dashboard/tasks/board", helper: "All my tasks", icon: <TasksIcon /> },
  { id: "dsr", label: "Submit DSR", href: "/dashboard/dsr", helper: "Daily report", icon: <DsrIcon /> },
  { id: "leave", label: "Leaves", href: "/dashboard/leaves", helper: "Apply or track", icon: <LeavesIcon /> },
] as const;

export function EmployeeDashboardOverview({ overview, roleBadge, userName, planner, plannerFirst = false }: EmployeeDashboardOverviewProps) {
  const [isPriorityAlertOpen, setIsPriorityAlertOpen] = useState(Boolean(overview.priorityAlert));
  const [isAssignmentBannerOpen, setIsAssignmentBannerOpen] = useState(Boolean(overview.unreadAssignments?.length));
  const cardByLabel = new Map(overview.cards.map((card) => [card.label, card]));
  const attendance = cardByLabel.get("Attendance")?.value ?? "Not Marked";
  const dsrToday = cardByLabel.get("DSR Today")?.value ?? "Pending";
  const pendingLeaves = cardByLabel.get("Pending Leaves")?.value ?? "0";

  return (
    <div className="space-y-5 px-3 pb-8 pt-1 font-sans [color-scheme:light] [&_h1]:font-sans [&_h2]:font-sans [&_h3]:font-sans sm:px-6 lg:px-7">
      {overview.priorityAlert && isPriorityAlertOpen && (
        <PriorityAlert
          actionLabel={overview.priorityAlert.actionLabel}
          actionUrl={overview.priorityAlert.actionUrl}
          detail={overview.priorityAlert.detail}
          onClose={() => setIsPriorityAlertOpen(false)}
          title={overview.priorityAlert.title}
        />
      )}
      {isAssignmentBannerOpen && overview.unreadAssignments && overview.unreadAssignments.length > 0 && (
        <AssignmentAlertBanner assignments={overview.unreadAssignments} onDismiss={() => setIsAssignmentBannerOpen(false)} />
      )}

      {plannerFirst && planner}

      <DashboardTasks tasks={overview.assignedTasks ?? []} userName={userName} />

      <div className="grid min-w-0 gap-5 xl:grid-cols-3">
        <MyProjects projects={overview.myProjects ?? []} />

        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">Today&apos;s checklist</h2>
              {roleBadge && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">{roleBadge}</span>}
            </div>
            <ul className="divide-y divide-slate-100">
              <ChecklistRow done={attendance !== "Not Marked" && attendance !== "Absent"} label="Attendance" value={attendance} href="/dashboard/attendance" />
              <ChecklistRow done={dsrToday === "Submitted"} label="Daily report (DSR)" value={dsrToday} href="/dashboard/dsr" />
              <ChecklistRow done={pendingLeaves === "0"} label="Leave requests" value={pendingLeaves === "0" ? "None pending" : `${pendingLeaves} awaiting review`} href="/dashboard/leaves" neutral />
            </ul>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-base font-semibold text-slate-900">Quick links</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {MAIN_LINKS.map((link) => (
                <Link key={link.id} href={link.href} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5 transition hover:border-violet-300 hover:bg-violet-50/50">
                  <span className="text-violet-600">{link.icon}</span>
                  <span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-800">{link.label}</span><span className="block truncate text-xs text-slate-500">{link.helper}</span></span>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>

      {!plannerFirst && planner}

      {overview.monthlyInsights?.length ? (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div><p className="text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-violet-600">My monthly progress</p><h2 className="mt-1 text-base font-semibold text-slate-900">Attendance &amp; DSR consistency</h2></div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">Month to date</span>
          </div>
          <div className="grid gap-px bg-slate-100 sm:grid-cols-3">
            {overview.monthlyInsights.map((card, index) => <MonthlyInsightCard card={card} index={index} key={card.label} />)}
          </div>
        </section>
      ) : null}
    </div>
  );
}

const PROJECT_STATUS_TONES: Record<string, string> = {
  PLANNING: "bg-slate-100 text-slate-700 ring-slate-200",
  IN_PROGRESS: "bg-sky-50 text-sky-700 ring-sky-200",
  ON_HOLD: "bg-amber-50 text-amber-800 ring-amber-200",
  COMPLETED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

function formatStatus(value: string) {
  return value.replaceAll("_", " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase());
}

function formatShortDate(dateKey: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return "";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${dateKey}T00:00:00Z`));
}

function MyProjects({ projects }: { projects: EmployeeProjectCard[] }) {
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 xl:col-span-2">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">My projects</h2>
          <p className="mt-0.5 text-xs text-slate-500">Clients and projects you are assigned to</p>
        </div>
        <Link href="/dashboard/projects" className="text-xs font-semibold text-violet-700 hover:text-violet-900">View all</Link>
      </div>
      {projects.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">You are not assigned to any project yet.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {projects.slice(0, 6).map((project) => {
            const due = formatShortDate(project.dueDate);
            return (
              <Link key={project.id} href="/dashboard/projects" className="group flex min-w-0 flex-col rounded-xl border border-slate-200 p-4 transition hover:border-violet-300 hover:shadow-[0_6px_18px_rgba(76,29,149,0.08)]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{project.clientName || "Internal"}</p>
                    <p className="mt-1 truncate text-sm font-semibold text-slate-900 group-hover:text-violet-700">{project.name}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.68rem] font-semibold ring-1 ring-inset ${PROJECT_STATUS_TONES[project.status] ?? PROJECT_STATUS_TONES.PLANNING}`}>{formatStatus(project.status)}</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  {project.openTaskCount > 0 && <span className="font-medium text-slate-700">{project.openTaskCount} open task{project.openTaskCount === 1 ? "" : "s"}</span>}
                  {due && <span>Due {due}</span>}
                  {project.priority === "HIGH" && <span className="font-semibold text-rose-600">High priority</span>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {projects.length > 6 && <p className="mt-3 text-xs text-slate-500">+{projects.length - 6} more on the projects page.</p>}
    </section>
  );
}

function ChecklistRow({ done, label, value, href, neutral = false }: { done: boolean; label: string; value: string; href: string; neutral?: boolean }) {
  return (
    <li>
      <Link href={href} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-violet-700">
        <span className="flex items-center gap-2.5">
          <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[0.7rem] font-bold ${done ? "bg-emerald-100 text-emerald-700" : neutral ? "bg-slate-100 text-slate-500" : "bg-amber-100 text-amber-700"}`} aria-hidden="true">{done ? "✓" : "!"}</span>
          <span className="font-medium text-slate-800">{label}</span>
        </span>
        <span className={`text-xs font-semibold ${done ? "text-emerald-700" : neutral ? "text-slate-500" : "text-amber-700"}`}>{value}</span>
      </Link>
    </li>
  );
}

function MonthlyInsightCard({ card, index }: { card: SummaryCard; index: number }) {
  const values = ["text-sky-700", "text-emerald-700", "text-violet-700"];
  return <article className="bg-white p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{card.label}</p><p className={`mt-2 text-3xl font-semibold tracking-tight ${values[index % values.length]}`}>{card.value}</p><p className="mt-2 text-xs leading-5 text-slate-600">{card.detail}</p></article>;
}

function PriorityAlert({ actionLabel, actionUrl, detail, onClose, title }: { actionLabel: string; actionUrl: string; detail: string; onClose: () => void; title: string }) {
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-rose-700">{title}</p>
          <p className="mt-1 text-sm text-rose-600">{detail}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link className="rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold uppercase tracking-[0.1em] text-white" href={actionUrl}>
            {actionLabel}
          </Link>
          <button className="rounded-full bg-white px-4 py-2 text-xs font-semibold uppercase tracking-[0.1em] text-rose-600 ring-1 ring-rose-200" onClick={onClose} type="button">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function AttendanceIcon() {
  return (
    <svg fill="none" height="17" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="17">
      <path d="M8 3v4M16 3v4M4 10h16" />
      <rect height="16" rx="2.5" width="16" x="4" y="5" />
      <path d="m8.5 15 2 2 5-5" />
    </svg>
  );
}

function TasksIcon() {
  return (
    <svg fill="none" height="17" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="17">
      <rect height="14" rx="2.5" width="16" x="4" y="6" />
      <path d="M8 11h8M8 15h5M9 6V4h6v2" />
    </svg>
  );
}

function DsrIcon() {
  return (
    <svg fill="none" height="17" stroke="currentColor" strokeLinecap="round" strokeWidth="2" viewBox="0 0 24 24" width="17">
      <path d="M5 19V9M10 19V5M15 19v-7M20 19V7M4 20h17" />
    </svg>
  );
}

function LeavesIcon() {
  return (
    <svg fill="none" height="17" stroke="currentColor" strokeLinecap="round" strokeWidth="2" viewBox="0 0 24 24" width="17">
      <rect height="17" rx="2.5" width="14" x="5" y="3.5" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </svg>
  );
}
