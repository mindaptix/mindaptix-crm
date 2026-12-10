"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateTaskStatus } from "@/features/dashboard/actions/tasks";
import { formatTaskDeadline, groupDashboardTasks, type DashboardTask } from "../deadline";

type Urgency = "overdue" | "today" | "upcoming" | "unscheduled";

const URGENCY_STYLES: Record<Urgency, { bar: string; chip: string; label: string; heading: string; count: string; timer: string }> = {
  overdue: { bar: "border-l-rose-500", chip: "bg-rose-50 text-rose-700 ring-rose-200", label: "Overdue", heading: "text-rose-700", count: "bg-rose-100 text-rose-700", timer: "text-rose-700" },
  today: { bar: "border-l-amber-500", chip: "bg-amber-50 text-amber-800 ring-amber-200", label: "Due today", heading: "text-amber-800", count: "bg-amber-100 text-amber-800", timer: "text-amber-700" },
  upcoming: { bar: "border-l-sky-500", chip: "bg-sky-50 text-sky-700 ring-sky-200", label: "Upcoming", heading: "text-sky-800", count: "bg-sky-100 text-sky-700", timer: "text-sky-700" },
  unscheduled: { bar: "border-l-slate-300", chip: "bg-slate-100 text-slate-600 ring-slate-200", label: "No deadline", heading: "text-slate-700", count: "bg-slate-100 text-slate-600", timer: "text-slate-500" },
};

const PRIORITY_RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

function countdown(milliseconds: number) {
  const seconds = Math.floor(Math.abs(milliseconds) / 1000);
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor(seconds / 3_600) % 24;
  const minutes = Math.floor(seconds / 60) % 60;
  const remaining = days ? `${days}d ${hours}h` : `${hours}h ${String(minutes).padStart(2, "0")}m`;
  return milliseconds < 0 ? `${remaining} late` : `${remaining} left`;
}

function greeting(now: number) {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).format(now));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function todayLabel(now: number) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" }).format(now);
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Overdue and today lists: high priority first, then earliest deadline. */
function byPriorityThenDeadline(a: DashboardTask, b: DashboardTask) {
  return (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) || a.deadlineAt.localeCompare(b.deadlineAt);
}

export function DashboardTasks({ tasks, userName }: { tasks: DashboardTask[]; userName?: string }) {
  const [now, setNow] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [statusOverrides, setStatusOverrides] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const router = useRouter();

  useEffect(() => {
    setNow(Date.now());
    const ticker = window.setInterval(() => setNow(Date.now()), 30_000);
    const refresher = window.setInterval(() => { if (!document.hidden) router.refresh(); }, 60_000);
    return () => { window.clearInterval(ticker); window.clearInterval(refresher); };
  }, [router]);

  // Server data wins once it arrives; drop optimistic overrides it already reflects.
  useEffect(() => { setStatusOverrides({}); }, [tasks]);

  const liveTasks = useMemo(() => tasks.map((task) => (statusOverrides[task.id] ? { ...task, status: statusOverrides[task.id] } : task)), [tasks, statusOverrides]);
  const groups = useMemo(() => {
    if (now === null) return null;
    const grouped = groupDashboardTasks(liveTasks, now);
    grouped.overdue.sort(byPriorityThenDeadline);
    grouped.today.sort(byPriorityThenDeadline);
    return grouped;
  }, [liveTasks, now]);
  const filtered = useMemo(() => {
    if (!groups) return null;
    const query = search.trim().toLowerCase();
    if (!query) return groups;
    return Object.fromEntries(Object.entries(groups).map(([key, rows]) => [key, rows.filter((task) => `${task.title} ${task.description} ${task.clientName ?? ""} ${task.projectName ?? ""}`.toLowerCase().includes(query))])) as typeof groups;
  }, [groups, search]);

  const inProgress = liveTasks.filter((task) => task.status === "IN_PROGRESS").length;
  const firstName = userName?.trim().split(/\s+/)[0];
  // The employee home has no other page heading; elsewhere this sits under one.
  const Heading = userName ? "h1" : "h2";

  function onStatusChange(task: DashboardTask, status: "IN_PROGRESS" | "COMPLETED") {
    setStatusOverrides((current) => ({ ...current, [task.id]: status }));
    setNotice(status === "COMPLETED" ? { tone: "ok", text: `"${task.title}" marked complete and sent for approval.` } : { tone: "ok", text: `"${task.title}" is now in progress.` });
  }
  function onStatusError(task: DashboardTask, message: string) {
    setStatusOverrides((current) => { const next = { ...current }; delete next[task.id]; return next; });
    setNotice({ tone: "error", text: message });
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.06)]" aria-label="Your work for today">
      <header className="border-b border-slate-200 bg-gradient-to-br from-slate-50 via-white to-violet-50/60 px-5 py-6 sm:px-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-600">{now ? todayLabel(now) : "Today"}</p>
            <Heading className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 sm:text-[1.7rem]">{now ? greeting(now) : "Hello"}{firstName ? `, ${firstName}` : ""}</Heading>
            {groups ? <DailySummary overdue={groups.overdue.length} today={groups.today.length} upcoming={groups.upcoming.length} /> : <p className="mt-2 text-sm text-slate-500">Loading your day…</p>}
          </div>
          <Link href="/dashboard/tasks" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-violet-300 hover:text-violet-700">Full task board <span aria-hidden="true">→</span></Link>
        </div>
        {groups && (
          <div className="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <StatTile label="Overdue" value={groups.overdue.length} hint={groups.overdue.length ? "Finish these first" : "All caught up"} tone={groups.overdue.length ? "rose" : "emerald"} />
            <StatTile label="Due today" value={groups.today.length} hint="Before end of day" tone="amber" />
            <StatTile label="Upcoming" value={groups.upcoming.length} hint="Later this week & beyond" tone="sky" />
            <StatTile label="In progress" value={inProgress} hint="Currently being worked on" tone="violet" />
          </div>
        )}
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-white px-5 py-3 sm:px-7">
        <p className="text-sm font-semibold text-slate-900">Today&apos;s priorities <span className="ml-1 font-normal text-slate-500">· deadlines in IST</span></p>
        <input aria-label="Search your tasks" type="search" placeholder="Search tasks or clients" value={search} onChange={(event) => setSearch(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-violet-400 focus:bg-white focus:ring-4 focus:ring-violet-100 sm:w-64" />
      </div>

      {notice && (
        <div role={notice.tone === "error" ? "alert" : "status"} className={`flex items-start justify-between gap-3 border-b px-5 py-2.5 text-sm sm:px-7 ${notice.tone === "error" ? "border-rose-100 bg-rose-50 text-rose-700" : "border-emerald-100 bg-emerald-50 text-emerald-800"}`}>
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold opacity-70 hover:opacity-100">Dismiss</button>
        </div>
      )}

      {!filtered ? <p className="p-6 text-sm text-slate-500" role="status">Loading task deadlines…</p> : (
        <div className="space-y-6 p-4 sm:p-6">
          {filtered.overdue.length + filtered.today.length === 0 && <EmptyFocus searchActive={Boolean(search.trim())} />}
          <TaskGroup urgency="overdue" title="Overdue — do these first" tasks={filtered.overdue} now={now!} onStatusChange={onStatusChange} onStatusError={onStatusError} />
          <TaskGroup urgency="today" title="Due today" tasks={filtered.today} now={now!} onStatusChange={onStatusChange} onStatusError={onStatusError} />
          <TaskGroup urgency="upcoming" title="Coming up" tasks={filtered.upcoming} now={now!} limit={4} onStatusChange={onStatusChange} onStatusError={onStatusError} />
          {filtered.unscheduled.length > 0 && <p className="text-xs text-slate-500">{plural(filtered.unscheduled.length, "open task")} without a deadline. <Link href="/dashboard/tasks" className="font-semibold text-violet-700 hover:text-violet-900">Plan them on the task board</Link>.</p>}
        </div>
      )}
    </section>
  );
}

function DailySummary({ overdue, today, upcoming }: { overdue: number; today: number; upcoming: number }) {
  if (!overdue && !today) {
    return <p className="mt-2 text-sm text-slate-600 sm:text-base">Nothing due today. {upcoming ? `You have ${plural(upcoming, "upcoming task")} to get ahead on.` : "Enjoy a clear queue."}</p>;
  }
  return (
    <p className="mt-2 text-sm text-slate-600 sm:text-base">
      You have <strong className="font-semibold text-amber-700">{plural(today, "task")} due today</strong>
      {overdue > 0 ? <> and <strong className="font-semibold text-rose-700">{overdue} overdue</strong></> : null}.
      {overdue > 0 ? " Clear the overdue work first." : " Let's get them done."}
    </p>
  );
}

const TILE_TONES = {
  rose: "border-rose-200 bg-rose-50 text-rose-700",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  sky: "border-sky-200 bg-sky-50 text-sky-700",
  violet: "border-violet-200 bg-violet-50 text-violet-700",
} as const;

function StatTile({ label, value, hint, tone }: { label: string; value: number; hint: string; tone: keyof typeof TILE_TONES }) {
  return (
    <div className={`rounded-xl border px-4 py-3 ${TILE_TONES[tone]}`}>
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] opacity-80">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">{value}</p>
      <p className="mt-0.5 truncate text-xs opacity-80">{hint}</p>
    </div>
  );
}

type StatusHandlers = {
  onStatusChange: (task: DashboardTask, status: "IN_PROGRESS" | "COMPLETED") => void;
  onStatusError: (task: DashboardTask, message: string) => void;
};

function TaskGroup({ urgency, title, tasks, now, limit, ...handlers }: { urgency: Urgency; title: string; tasks: DashboardTask[]; now: number; limit?: number } & StatusHandlers) {
  if (!tasks.length) return null;
  const style = URGENCY_STYLES[urgency];
  const visible = limit ? tasks.slice(0, limit) : tasks;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className={`text-sm font-semibold ${style.heading}`}>{title}</h2>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${style.count}`}>{tasks.length}</span>
        </div>
        {limit && tasks.length > limit && <Link href="/dashboard/tasks" className="text-xs font-semibold text-violet-700 hover:text-violet-900">View all {tasks.length}</Link>}
      </div>
      <div className={urgency === "upcoming" ? "grid gap-3 lg:grid-cols-2" : "space-y-3"}>
        {visible.map((task) => <TaskCard key={task.id} task={task} urgency={urgency} now={now} compact={urgency === "upcoming"} {...handlers} />)}
      </div>
    </div>
  );
}

function TaskCard({ task, urgency, now, compact, onStatusChange, onStatusError }: { task: DashboardTask; urgency: Urgency; now: number; compact: boolean } & StatusHandlers) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const style = URGENCY_STYLES[urgency];
  const deadline = new Date(task.deadlineAt).getTime();
  const hasDeadline = Number.isFinite(deadline);
  const isInProgress = task.status === "IN_PROGRESS";
  const canStart = task.status === "PENDING" || task.status === "REJECTED";
  const canComplete = canStart || isInProgress;

  function update(status: "IN_PROGRESS" | "COMPLETED") {
    const formData = new FormData();
    formData.set("taskId", task.id);
    formData.set("status", status);
    onStatusChange(task, status);
    startTransition(async () => {
      try {
        const result = await updateTaskStatus(formData);
        if (!result.ok) throw new Error(result.error);
        router.refresh();
      } catch (error) {
        onStatusError(task, error instanceof Error ? error.message : "Could not update the task. Please try again.");
      }
    });
  }

  return (
    <article className={`rounded-xl border border-l-4 border-slate-200 ${style.bar} bg-white p-4 transition hover:shadow-[0_8px_24px_rgba(15,23,42,0.08)] ${pending ? "opacity-60" : ""}`}>
      <div className={`flex flex-col gap-4 ${compact ? "" : "md:flex-row md:items-start md:justify-between"}`}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-wide ring-1 ring-inset ${style.chip}`}>{style.label}</span>
            {task.priority === "HIGH" && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-wide text-white">High priority</span>}
            {isInProgress && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-wide text-violet-700 ring-1 ring-inset ring-violet-200">In progress</span>}
            {task.status === "REJECTED" && <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-wide text-orange-700 ring-1 ring-inset ring-orange-200">Sent back</span>}
          </div>
          <Link href="/dashboard/tasks" className="mt-2 block text-base font-semibold leading-snug text-slate-900 hover:text-violet-700">{task.title}</Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            {(task.clientName || task.projectName) && (
              <span className="inline-flex items-center gap-1 font-medium text-slate-700"><BriefcaseIcon />{task.clientName || task.projectName}{task.clientName && task.projectName && task.projectName !== task.clientName ? <span className="font-normal text-slate-400">· {task.projectName}</span> : null}</span>
            )}
            {task.assignedByName && <span>{task.assignedBySelf ? "Self-created" : <>From <span className="font-medium text-slate-700">{task.assignedByName}</span></>}</span>}
          </div>
          {task.description && !compact && <p className="mt-2 line-clamp-2 max-w-3xl text-sm leading-6 text-slate-600">{task.description}</p>}
        </div>

        <div className={`flex shrink-0 flex-col gap-3 ${compact ? "sm:flex-row sm:items-center sm:justify-between" : "md:w-56 md:items-end"}`}>
          <div className={compact ? "" : "md:text-right"}>
            <p className={`text-sm font-semibold tabular-nums ${style.timer}`}>{hasDeadline ? countdown(deadline - now) : "No deadline"}</p>
            <p className="mt-0.5 text-xs text-slate-500">{hasDeadline ? formatTaskDeadline(task.deadlineAt) : "Set a due time on the task board"}</p>
          </div>
          {canComplete && (
            <div className="flex gap-2">
              {canStart && <button type="button" disabled={pending} onClick={() => update("IN_PROGRESS")} className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:text-violet-700 disabled:cursor-not-allowed">Start</button>}
              <button type="button" disabled={pending} onClick={() => update("COMPLETED")} className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed"><CheckIcon />Mark complete</button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function EmptyFocus({ searchActive }: { searchActive: boolean }) {
  return (
    <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/60 px-5 py-8 text-center">
      <p className="text-sm font-semibold text-emerald-800">{searchActive ? "No tasks match your search" : "You're all caught up for today"}</p>
      <p className="mt-1 text-sm text-emerald-700/80">{searchActive ? "Try a different task or client name." : "Nothing overdue or due today. Check what's coming up below."}</p>
    </div>
  );
}

function BriefcaseIcon() {
  return <svg aria-hidden="true" fill="none" height="13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="13"><rect height="13" rx="2" width="18" x="3" y="7" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></svg>;
}

function CheckIcon() {
  return <svg aria-hidden="true" fill="none" height="13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" viewBox="0 0 24 24" width="13"><path d="m5 12 5 5 9-10" /></svg>;
}
