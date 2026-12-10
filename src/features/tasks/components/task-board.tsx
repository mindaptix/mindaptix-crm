"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { type ReactNode, startTransition, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { closeTask, reviewTask, updateTaskStatus } from "@/features/dashboard/actions/tasks";
import { emitDashboardSync, subscribeDashboardSync } from "@/features/dashboard/lib/live-sync";
import type { TaskBoardCard, TaskBoardData, TaskBoardStats } from "@/features/tasks/board-types";
import { formatTaskDeadline } from "@/features/tasks/deadline";

async function updateStatusOrThrow(form: FormData) {
  const result = await updateTaskStatus(form);
  if (!result.ok) throw new Error(result.error);
}

type ColumnKey = "backlog" | "progress" | "review" | "done";

const COLUMNS: Array<{ key: ColumnKey; title: string; hint: string; color: string }> = [
  { key: "backlog", title: "Not started", hint: "Backlog and tasks sent back", color: "#579bfc" },
  { key: "progress", title: "Working on it", hint: "Being worked on right now", color: "#fdab3d" },
  { key: "review", title: "Waiting for review", hint: "Sent for approval", color: "#a25ddc" },
  { key: "done", title: "Done this month", hint: "Approved and closed", color: "#00c875" },
];

const PRIORITY: Record<string, { label: string; color: string }> = {
  HIGH: { label: "High", color: "#e2445c" },
  MEDIUM: { label: "Medium", color: "#fdab3d" },
  LOW: { label: "Low", color: "#00c875" },
};

const STATUS: Record<string, { label: string; color: string }> = {
  PENDING: { label: "Not started", color: "#579bfc" },
  REJECTED: { label: "Sent back", color: "#e2445c" },
  IN_PROGRESS: { label: "Working on it", color: "#fdab3d" },
  COMPLETED: { label: "In review", color: "#a25ddc" },
  CLOSED: { label: "Done", color: "#00c875" },
};

const VERIFICATION: Record<string, { label: string; className: string }> = {
  VERIFIED: { label: "Kryvo: verified", className: "bg-emerald-50 text-emerald-700" },
  NEEDS_REVIEW: { label: "Kryvo: needs review", className: "bg-amber-50 text-amber-700" },
  SUSPICIOUS: { label: "Kryvo: suspicious", className: "bg-rose-50 text-rose-700" },
  PENDING: { label: "Kryvo: checking", className: "bg-slate-100 text-slate-600" },
  RUNNING: { label: "Kryvo: checking", className: "bg-slate-100 text-slate-600" },
  ERROR: { label: "Kryvo: check failed", className: "bg-slate-100 text-slate-600" },
};

const PALETTE = ["#579bfc", "#a25ddc", "#00c875", "#fdab3d", "#e2445c", "#037f4c", "#ff642e", "#0086c0", "#9d50dd", "#784bd1"];

function columnOf(card: TaskBoardCard): ColumnKey {
  if (card.status === "IN_PROGRESS") return "progress";
  if (card.status === "COMPLETED") return "review";
  if (card.status === "CLOSED") return "done";
  return "backlog";
}

function avatarColor(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
}

function dueLabel(card: TaskBoardCard) {
  if (card.deadlineAt) return formatTaskDeadline(card.deadlineAt);
  return card.dueDate || "No due date";
}

function sortCards(cards: TaskBoardCard[], column: ColumnKey) {
  if (column === "done" || column === "review") return [...cards].sort((a, b) => (b.completedAt || b.updatedAt).localeCompare(a.completedAt || a.updatedAt));
  return [...cards].sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    const x = a.deadlineAt || "9999";
    const y = b.deadlineAt || "9999";
    return x.localeCompare(y) || a.title.localeCompare(b.title);
  });
}

export function TaskBoard({ data }: { data: TaskBoardData }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [person, setPerson] = useState("ALL");
  const [onlyMine, setOnlyMine] = useState(false);
  const [groupBy, setGroupBy] = useState<"status" | "person">("status");
  const [openId, setOpenId] = useState<string | null>(null);

  const refresh = useCallback(() => startTransition(() => router.refresh()), [router]);

  useEffect(() => {
    const unsubscribe = subscribeDashboardSync(refresh);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { unsubscribe(); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [refresh]);

  const isLeader = data.viewerRole === "SUPER_ADMIN";
  const pinLabel = data.viewerRole === "MANAGER" ? "My team & me" : "My tasks";
  const hasPinned = data.cards.some((card) => card.isMine || card.isTeam);

  const people = useMemo(() => {
    const map = new Map<string, string>();
    for (const card of data.cards) map.set(card.assignedUserId, card.assignedUserName);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data.cards]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.cards.filter((card) => {
      if (onlyMine && !card.isMine && !card.isTeam) return false;
      if (person !== "ALL" && card.assignedUserId !== person) return false;
      if (!q) return true;
      return [card.title, card.description, card.assignedUserName, card.projectName, card.labels.join(" ")].join(" ").toLowerCase().includes(q);
    });
  }, [data.cards, onlyMine, person, search]);

  const openCard = data.cards.find((card) => card.id === openId) ?? null;
  const workingPeople = new Set(data.cards.filter((card) => card.status === "IN_PROGRESS").map((card) => card.assignedUserId)).size;

  const personLanes = useMemo(() => {
    const map = new Map<string, { id: string; name: string; photo: string; cards: TaskBoardCard[] }>();
    for (const card of visible) {
      if (card.status === "CLOSED") continue;
      const lane = map.get(card.assignedUserId) ?? { id: card.assignedUserId, name: card.assignedUserName, photo: card.assignedUserPhotoUrl, cards: [] };
      lane.cards.push(card);
      map.set(card.assignedUserId, lane);
    }
    return [...map.values()].sort((a, b) => (a.id === data.viewerId ? -1 : b.id === data.viewerId ? 1 : a.name.localeCompare(b.name)));
  }, [visible, data.viewerId]);

  return (
    <div className="space-y-4 px-3 py-3 sm:px-7 sm:py-5">
      <BoardStats stats={data.stats} />

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">Task board</h2>
            <p className="text-xs text-slate-500">{workingPeople} {workingPeople === 1 ? "person" : "people"} working right now · refreshes every minute</p>
          </div>
          <div aria-label="Group cards by" className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold" role="group">
            {(["status", "person"] as const).map((key) => (
              <button aria-pressed={groupBy === key} className={`rounded-md px-3 py-1.5 transition ${groupBy === key ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`} key={key} onClick={() => setGroupBy(key)} type="button">
                {key === "status" ? "Lanes by status" : "Lanes by person"}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-2.5">
          <div className="relative flex min-w-[200px] flex-1 items-center">
            <svg className="pointer-events-none absolute left-3 text-slate-400" fill="none" height="14" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="14"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg>
            <input className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100" onChange={(event) => setSearch(event.target.value)} placeholder="Search task, person or project…" value={search} />
          </div>
          <select aria-label="Filter by person" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-400" onChange={(event) => setPerson(event.target.value)} value={person}>
            <option value="ALL">Everyone</option>
            {people.map(([id, name]) => <option key={id} value={id}>{id === data.viewerId ? `${name} (me)` : name}</option>)}
          </select>
          {hasPinned ? (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
              <input checked={onlyMine} className="accent-blue-600" onChange={(event) => setOnlyMine(event.target.checked)} type="checkbox" />
              Only {pinLabel.toLowerCase()}
            </label>
          ) : null}
        </div>
      </section>

      {groupBy === "status" ? (
        <div className="-mx-3 snap-x snap-mandatory overflow-x-auto px-3 pb-2 sm:-mx-7 sm:px-7 thin-scrollbar">
          <div className="flex gap-3 [&>section]:w-[84vw] [&>section]:shrink-0 [&>section]:snap-start sm:[&>section]:w-[300px] xl:[&>section]:w-auto xl:[&>section]:min-w-0 xl:[&>section]:flex-1">
            {COLUMNS.map((column) => {
              const cards = sortCards(visible.filter((card) => columnOf(card) === column.key), column.key);
              const pinned = isLeader ? [] : cards.filter((card) => card.isMine || card.isTeam);
              const others = isLeader ? cards : cards.filter((card) => !card.isMine && !card.isTeam);
              return (
                <Lane color={column.color} count={cards.length} hint={column.hint} key={column.key} title={column.title}>
                  {cards.length === 0 ? <EmptyLane /> : null}
                  {pinned.length ? <GroupLabel text={pinLabel} count={pinned.length} /> : null}
                  {pinned.map((card) => <BoardCard card={card} key={card.id} onOpen={() => setOpenId(card.id)} showLock={!isLeader} />)}
                  {pinned.length && others.length ? <GroupLabel text="Everyone else (view only)" count={others.length} /> : null}
                  {others.map((card) => <BoardCard card={card} key={card.id} onOpen={() => setOpenId(card.id)} showLock={!isLeader} />)}
                </Lane>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="-mx-3 overflow-x-auto px-3 pb-2 sm:-mx-7 sm:px-7 thin-scrollbar">
          <div className="flex gap-3">
            {personLanes.length === 0 ? <p className="w-full rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-500">No open tasks match these filters.</p> : null}
            {personLanes.map((lane) => {
              const cards = [...lane.cards].sort((a, b) => COLUMNS.findIndex((c) => c.key === columnOf(b)) - COLUMNS.findIndex((c) => c.key === columnOf(a)) || (a.deadlineAt || "9999").localeCompare(b.deadlineAt || "9999"));
              return (
                <div className="w-[290px] shrink-0" key={lane.id}>
                  <Lane avatar={<Avatar name={lane.name} photo={lane.photo} size={26} />} color={avatarColor(lane.name)} count={cards.length} hint={`${cards.filter((card) => card.status === "IN_PROGRESS").length} working · ${cards.filter((card) => card.isOverdue).length} overdue`} title={lane.id === data.viewerId ? `${lane.name} (me)` : lane.name}>
                    {cards.map((card) => <BoardCard card={card} hideAssignee key={card.id} onOpen={() => setOpenId(card.id)} showLock={!isLeader} />)}
                  </Lane>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {openCard ? <TaskDetailsModal canCloseAny={data.canCloseAny} canReview={data.canReview} card={openCard} onClose={() => setOpenId(null)} onUpdated={refresh} /> : null}
    </div>
  );
}

function BoardStats({ stats }: { stats: TaskBoardStats }) {
  const scopeLabel = stats.scope === "me" ? "Your numbers" : stats.scope === "team" ? "Your team" : "Whole company";
  const tiles: Array<{ label: string; value: string | number; sub: string; color: string }> = [
    { label: "Done this month", value: stats.doneThisMonth, sub: stats.onTimeRate === null ? `${stats.assignedThisMonth} assigned this month` : `${stats.onTimeRate}% on time · ${stats.assignedThisMonth} assigned`, color: "#00c875" },
    { label: "Remaining", value: stats.remaining, sub: `${stats.sentBack} sent back to fix`, color: "#579bfc" },
    { label: "Working on it", value: stats.inProgress, sub: "Started, not yet sent", color: "#fdab3d" },
    { label: "Waiting for review", value: stats.inReview, sub: "Sent for approval", color: "#a25ddc" },
    { label: "Overdue", value: stats.overdue, sub: stats.overdue ? "Past the deadline" : "Nothing late", color: "#e2445c" },
    { label: "DSR reports", value: stats.dsrThisMonth, sub: "Submitted this month", color: "#0086c0" },
  ];
  return (
    <section aria-label="Task stats">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-slate-800">{scopeLabel} · {stats.monthLabel}</p>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:gap-2.5 xl:grid-cols-6">
        {tiles.map((tile) => (
          <article className="relative overflow-hidden rounded-xl border border-slate-200 bg-white px-3 py-2.5 sm:px-4 sm:py-3" key={tile.label}>
            <span className="absolute inset-y-0 left-0 w-1" style={{ background: tile.color }} />
            <p className="truncate text-[0.7rem] font-medium text-slate-500 sm:text-xs">{tile.label}</p>
            <p className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 sm:mt-1 sm:text-2xl">{tile.value}</p>
            <p className="mt-0.5 hidden truncate text-[0.7rem] text-slate-500 sm:block">{tile.sub}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function Lane({ title, hint, color, count, avatar, children }: { title: string; hint: string; color: string; count: number; avatar?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-h-[340px] flex-col overflow-hidden rounded-xl bg-[#f0f2f7]">
      <header className="flex items-center gap-2 rounded-t-xl px-3 py-2.5 text-white" style={{ background: color }}>
        {avatar}
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold">{title}</h3>
          <p className="truncate text-[0.7rem] text-white/85">{hint}</p>
        </div>
        <span className="rounded-full bg-white/25 px-2 py-0.5 text-xs font-semibold">{count}</span>
      </header>
      <div className="flex-1 space-y-2 p-2 lg:max-h-[calc(100dvh-330px)] lg:overflow-y-auto thin-scrollbar">{children}</div>
    </section>
  );
}

function EmptyLane() {
  return <p className="rounded-lg border border-dashed border-slate-300 bg-white/60 px-4 py-8 text-center text-xs text-slate-500">No tasks here.</p>;
}

function GroupLabel({ text, count }: { text: string; count: number }) {
  return (
    <div className="flex items-center gap-2 px-1 pt-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-slate-500">
      <span>{text}</span>
      <span className="rounded-full bg-white px-1.5 py-0.5 text-slate-600 shadow-sm">{count}</span>
      <span className="h-px flex-1 bg-slate-300/70" />
    </div>
  );
}

function Avatar({ name, photo, size = 24 }: { name: string; photo: string; size?: number }) {
  if (photo) return <Image alt={name} className="shrink-0 rounded-full object-cover" height={size} src={photo} width={size} />;
  return (
    <span className="grid shrink-0 place-items-center rounded-full font-semibold text-white" style={{ background: avatarColor(name), width: size, height: size, fontSize: size * 0.42 }}>
      {initials(name)}
    </span>
  );
}

function BoardCard({ card, onOpen, hideAssignee = false, showLock = true }: { card: TaskBoardCard; onOpen: () => void; hideAssignee?: boolean; showLock?: boolean }) {
  const priority = PRIORITY[card.priority] ?? PRIORITY.MEDIUM;
  const status = STATUS[card.status] ?? STATUS.PENDING;
  return (
    <button
      className={`group relative block w-full overflow-hidden rounded-xl border bg-white text-left shadow-[0_1px_3px_rgba(15,23,42,0.08)] transition hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(15,23,42,0.12)] focus:outline-none focus:ring-2 focus:ring-blue-300 ${card.isMine ? "border-blue-300 ring-1 ring-blue-100" : "border-slate-200"}`}
      onClick={onOpen}
      type="button"
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: priority.color }} />
      <div className="py-3 pl-4 pr-3">
        <div className="flex items-start justify-between gap-2">
          <h4 className="line-clamp-2 text-[0.92rem] font-semibold leading-snug text-slate-900">{card.title}</h4>
          {card.isMine ? <span className="shrink-0 rounded-md bg-blue-600 px-1.5 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-white">You</span> : null}
        </div>
        {card.projectName ? (
          <p className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate rounded-md bg-slate-100 px-2 py-0.5 text-[0.7rem] font-medium text-slate-600">
            <svg fill="none" height="11" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="11"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
            <span className="truncate">{card.projectName}</span>
          </p>
        ) : null}
        {hideAssignee ? null : (
          <div className="mt-2.5 flex items-center gap-2">
            <Avatar name={card.assignedUserName} photo={card.assignedUserPhotoUrl} />
            <span className="min-w-0 truncate text-xs text-slate-500">Assigned to <span className="font-semibold text-slate-800">{card.assignedUserName}</span></span>
          </div>
        )}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[0.68rem] font-semibold">
          <span className="rounded px-2 py-0.5 text-white" style={{ background: status.color }}>{status.label}</span>
          <span className="rounded px-2 py-0.5" style={{ background: `${priority.color}1a`, color: priority.color }}>{priority.label}</span>
          <span className={`rounded px-2 py-0.5 ${card.isOverdue ? "bg-rose-50 text-rose-600" : "bg-slate-100 text-slate-600"}`}>{card.isOverdue ? (card.status === "CLOSED" || card.status === "COMPLETED" ? "Late · " : "⚠ Overdue · ") : ""}{dueLabel(card)}</span>
          {card.status === "COMPLETED" && VERIFICATION[card.verificationStatus] ? <span className={`rounded px-2 py-0.5 ${VERIFICATION[card.verificationStatus].className}`}>{VERIFICATION[card.verificationStatus].label}</span> : null}
          {showLock && !card.isMine ? <span className="ml-auto text-slate-400" title="View only">🔒</span> : null}
        </div>
      </div>
    </button>
  );
}

function TaskDetailsModal({ card, canCloseAny, canReview, onClose, onUpdated }: { card: TaskBoardCard; canCloseAny: boolean; canReview: boolean; onClose: () => void; onUpdated: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [closing, setClosing] = useState(false);
  const priority = PRIORITY[card.priority] ?? PRIORITY.MEDIUM;
  const status = STATUS[card.status] ?? STATUS.PENDING;
  const column = columnOf(card);
  const inBacklog = column === "backlog";
  const isOpen = column === "backlog" || column === "progress";

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  async function run(action: () => Promise<void>, event: string, closeAfter = false) {
    setBusy(true);
    setError("");
    try {
      await action();
      emitDashboardSync(event);
      onUpdated();
      if (closeAfter) onClose();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Could not update the task. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function review(action: "ACCEPT" | "REJECT") {
    const form = new FormData();
    form.set("taskId", card.id);
    form.set("action", action);
    void run(() => reviewTask(form), "task-reviewed", true);
  }

  function setStatus(next: "IN_PROGRESS" | "PENDING") {
    const form = new FormData();
    form.set("taskId", card.id);
    form.set("status", next);
    void run(() => updateStatusOrThrow(form), "task-updated");
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div aria-modal="true" className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose} role="dialog">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)] sm:rounded-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="h-1.5 shrink-0" style={{ background: status.color }} />
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[0.7rem] font-semibold">
              <span className="rounded px-2 py-0.5 text-white" style={{ background: status.color }}>{status.label}</span>
              <span className="rounded px-2 py-0.5" style={{ background: `${priority.color}1a`, color: priority.color }}>{priority.label} priority</span>
              {card.isOverdue ? <span className="rounded bg-rose-50 px-2 py-0.5 text-rose-600">⚠ Overdue</span> : null}
              {!card.isMine && !canCloseAny && !(canReview && column === "review") ? <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-500">🔒 View only</span> : null}
            </div>
            <h3 className="mt-2 text-lg font-semibold leading-snug text-slate-900">{card.title}</h3>
          </div>
          <button aria-label="Close" className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-slate-900" onClick={onClose} type="button">
            <svg fill="none" height="16" viewBox="0 0 24 24" width="16"><path d="M18 6 6 18M6 6l12 12" stroke="currentColor" strokeLinecap="round" strokeWidth="2" /></svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Detail label="Assigned to"><span className="flex items-center gap-2"><Avatar name={card.assignedUserName} photo={card.assignedUserPhotoUrl} size={22} />{card.assignedUserName}{card.isMine ? " (you)" : ""}</span></Detail>
            <Detail label="Assigned by">{card.assignedByName}</Detail>
            <Detail label="Project">{card.projectName || "Not linked"}</Detail>
            <Detail label="Due">{dueLabel(card)}</Detail>
          </dl>

          <div>
            <p className="mb-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-slate-500">Details</p>
            <p className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">{card.description}</p>
          </div>

          {card.labels.length ? (
            <div className="flex flex-wrap gap-1.5">{card.labels.map((label) => <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700" key={label}>{label}</span>)}</div>
          ) : null}

          {card.checklist.length ? (
            <div>
              <p className="mb-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-slate-500">Checklist</p>
              <ul className="space-y-1 text-sm text-slate-700">{card.checklist.map((item) => <li className={item.completed ? "text-emerald-700 line-through" : ""} key={item.title}>{item.completed ? "✓" : "○"} {item.title}</li>)}</ul>
            </div>
          ) : null}

          {card.attachments.length ? (
            <div className="flex flex-wrap gap-2">{card.attachments.map((file) => <a className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:brightness-95" href={file.url} key={file.url} rel="noreferrer" target="_blank">📎 {file.name}</a>)}</div>
          ) : null}

          {(column === "review" || column === "done") && (card.completionNote || card.proofUrls.length || card.verificationSummary) ? (
            <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/50 p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-violet-700">Completion sent{card.completedAt ? ` · ${new Date(card.completedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}</p>
              {card.completionNote ? <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{card.completionNote}</p> : null}
              {card.proofUrls.length ? <div className="flex flex-wrap gap-2">{card.proofUrls.map((url) => <a className="max-w-full truncate rounded-md border border-violet-200 bg-white px-2.5 py-1 text-xs font-medium text-violet-700 hover:bg-violet-50" href={url} key={url} rel="noreferrer" target="_blank">🔗 {url}</a>)}</div> : null}
              {card.verificationSummary ? (
                <p className="text-xs text-slate-600">
                  {VERIFICATION[card.verificationStatus] ? <span className={`mr-1.5 rounded px-1.5 py-0.5 font-semibold ${VERIFICATION[card.verificationStatus].className}`}>{VERIFICATION[card.verificationStatus].label}</span> : null}
                  {card.verificationSummary}
                </p>
              ) : null}
            </div>
          ) : null}

          {column === "review" && card.isMine ? <p className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm text-violet-800">You sent this task for approval. You&apos;ll be notified once it&apos;s approved or sent back.</p> : null}

          {card.status === "REJECTED" && card.isMine ? <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">This task was sent back. Start it again, fix it, and close it once done.</p> : null}

          {closing && card.canChangeStatus ? (
            <form
              action={(form) => run(() => updateStatusOrThrow(form), "task-updated", true)}
              className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4"
            >
              <input name="taskId" type="hidden" value={card.id} />
              <input name="status" type="hidden" value="COMPLETED" />
              <p className="text-sm font-semibold text-slate-800">Close this task</p>
              <p className="text-xs text-slate-500">Your closure goes to the Super Admin for approval.</p>
              <textarea className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500" maxLength={1000} name="completionNote" placeholder={card.isInfoTask ? "Write the info / update that was asked for" : "What exactly did you complete?"} required rows={3} />
              <input className={`w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 ${card.hasLinkedRepo || card.isInfoTask ? "border-slate-300" : "border-amber-300"}`} name="proofUrls" placeholder={card.isInfoTask ? "Links (optional)" : card.hasLinkedRepo ? "Proof links (optional): live page / PR" : "Proof of work: live page / Figma / Drive link"} />
              {card.isInfoTask ? (
                <p className="text-[11px] text-slate-500">Info / update task: your written reply is enough, no proof link needed.</p>
              ) : card.hasLinkedRepo ? (
                <p className="text-[11px] text-slate-500">GitHub repo linked: your commits will be checked automatically.</p>
              ) : (
                <>
                  <label className="flex items-center gap-2 text-xs text-slate-600">or screenshot <input accept="image/png,image/jpeg,image/webp" className="text-xs" name="proofScreenshot" type="file" /></label>
                  <p className="text-[11px] text-amber-700">No GitHub repo is linked to this work, so a link or a screenshot is required.</p>
                </>
              )}
              <div className="flex justify-end gap-2">
                <button className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-white" onClick={() => setClosing(false)} type="button">Cancel</button>
                <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60" disabled={busy} type="submit">{busy ? "Sending…" : "Close task"}</button>
              </div>
            </form>
          ) : null}

          {error ? <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-6 py-3">
          {isOpen && !card.isMine && !canCloseAny ? <p className="mr-auto text-xs text-slate-500">Only {card.assignedUserName} can start or close this task.</p> : null}
          {column === "done" ? <p className="mr-auto text-xs font-medium text-emerald-700">✓ Approved and closed</p> : null}
          {column === "review" && canReview && !card.isMine ? (
            <>
              <button className="rounded-lg border border-rose-200 bg-white px-4 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60" disabled={busy} onClick={() => review("REJECT")} type="button">Send back</button>
              {canCloseAny ? <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60" disabled={busy} onClick={() => review("ACCEPT")} type="button">✓ Approve &amp; close</button> : null}
            </>
          ) : null}
          {card.canChangeStatus && inBacklog ? (
            <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60" disabled={busy} onClick={() => setStatus("IN_PROGRESS")} type="button">▶ Start task</button>
          ) : null}
          {card.canChangeStatus && !inBacklog && !closing ? (
            <>
              <button className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-white disabled:opacity-60" disabled={busy} onClick={() => setStatus("PENDING")} type="button">Move back to backlog</button>
              <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60" disabled={busy} onClick={() => setClosing(true)} type="button">✓ Close task</button>
            </>
          ) : null}
          {canCloseAny && isOpen && !card.isMine ? (
            <button
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
              disabled={busy}
              onClick={() => {
                const form = new FormData();
                form.set("taskId", card.id);
                void run(async () => { const result = await closeTask(form); if (result.error) throw new Error(result.error); }, "task-closed", true);
              }}
              type="button"
            >
              Close task (admin)
            </button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-100 px-3 py-2">
      <dt className="text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</dt>
      <dd className="mt-0.5 font-medium text-slate-800">{children}</dd>
    </div>
  );
}
