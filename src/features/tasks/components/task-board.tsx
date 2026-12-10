"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { type ReactNode, startTransition, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { closeTask, updateTaskStatus } from "@/features/dashboard/actions/tasks";
import { emitDashboardSync, subscribeDashboardSync } from "@/features/dashboard/lib/live-sync";
import type { TaskBoardCard, TaskBoardData } from "@/features/tasks/board-types";
import { formatTaskDeadline } from "@/features/tasks/deadline";

async function updateStatusOrThrow(form: FormData) {
  const result = await updateTaskStatus(form);
  if (!result.ok) throw new Error(result.error);
}

type ColumnKey = "backlog" | "progress";

const COLUMNS: Array<{ key: ColumnKey; title: string; hint: string; color: string; soft: string }> = [
  { key: "backlog", title: "Backlog", hint: "Not started yet. Nobody is working on these.", color: "#579bfc", soft: "rgba(87,155,252,0.08)" },
  { key: "progress", title: "In Progress", hint: "Being worked on right now.", color: "#fdab3d", soft: "rgba(253,171,61,0.09)" },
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
};

const PALETTE = ["#579bfc", "#a25ddc", "#00c875", "#fdab3d", "#e2445c", "#037f4c", "#ff642e", "#0086c0", "#9d50dd", "#784bd1"];

function columnOf(card: TaskBoardCard): ColumnKey {
  return card.status === "IN_PROGRESS" ? "progress" : "backlog";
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

function sortCards(cards: TaskBoardCard[]) {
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

  return (
    <div className="space-y-4 px-3 py-3 sm:px-7 sm:py-6">
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Workspace / Task board</p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">Team Task Board</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {data.cards.filter((card) => columnOf(card) === "backlog").length} in backlog · {data.cards.filter((card) => columnOf(card) === "progress").length} in progress · {workingPeople} {workingPeople === 1 ? "person" : "people"} working now
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <div className="relative flex min-w-[200px] flex-1 items-center">
            <svg className="pointer-events-none absolute left-3 text-slate-400" fill="none" height="14" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="14"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg>
            <input className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" onChange={(event) => setSearch(event.target.value)} placeholder="Search task, person or project…" value={search} />
          </div>
          <select className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-400" onChange={(event) => setPerson(event.target.value)} value={person}>
            <option value="ALL">Everyone</option>
            {people.map(([id, name]) => <option key={id} value={id}>{id === data.viewerId ? `${name} (me)` : name}</option>)}
          </select>
          {hasPinned ? (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
              <input checked={onlyMine} className="accent-indigo-600" onChange={(event) => setOnlyMine(event.target.checked)} type="checkbox" />
              Only {pinLabel.toLowerCase()}
            </label>
          ) : null}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {COLUMNS.map((column) => {
          const cards = sortCards(visible.filter((card) => columnOf(card) === column.key));
          const pinned = isLeader ? [] : cards.filter((card) => card.isMine || card.isTeam);
          const others = isLeader ? cards : cards.filter((card) => !card.isMine && !card.isTeam);
          return (
            <section className="flex min-h-[320px] flex-col overflow-hidden rounded-2xl border border-slate-200 shadow-sm" key={column.key} style={{ background: column.soft }}>
              <header className="flex items-center justify-between gap-3 px-4 py-3 text-white" style={{ background: column.color }}>
                <div>
                  <h3 className="text-base font-semibold">{column.title}</h3>
                  <p className="text-xs text-white/85">{column.hint}</p>
                </div>
                <span className="rounded-full bg-white/25 px-2.5 py-0.5 text-sm font-semibold">{cards.length}</span>
              </header>
              <div className="flex-1 space-y-2.5 p-3 lg:max-h-[calc(100dvh-280px)] lg:overflow-y-auto">
                {cards.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 bg-white/60 px-4 py-10 text-center text-sm text-slate-500">No tasks here.</p> : null}
                {pinned.length ? <GroupLabel text={pinLabel} count={pinned.length} /> : null}
                {pinned.map((card) => <BoardCard card={card} key={card.id} onOpen={() => setOpenId(card.id)} />)}
                {pinned.length && others.length ? <GroupLabel text="Everyone else (view only)" count={others.length} /> : null}
                {others.map((card) => <BoardCard card={card} key={card.id} onOpen={() => setOpenId(card.id)} />)}
              </div>
            </section>
          );
        })}
      </div>

      {openCard ? <TaskDetailsModal canCloseAny={data.canCloseAny} card={openCard} onClose={() => setOpenId(null)} onUpdated={refresh} /> : null}
    </div>
  );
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

function BoardCard({ card, onOpen }: { card: TaskBoardCard; onOpen: () => void }) {
  const priority = PRIORITY[card.priority] ?? PRIORITY.MEDIUM;
  const status = STATUS[card.status] ?? STATUS.PENDING;
  return (
    <button
      className={`group relative block w-full overflow-hidden rounded-xl border bg-white text-left shadow-[0_1px_3px_rgba(15,23,42,0.08)] transition hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(15,23,42,0.12)] focus:outline-none focus:ring-2 focus:ring-indigo-300 ${card.isMine ? "border-indigo-300 ring-1 ring-indigo-100" : "border-slate-200"}`}
      onClick={onOpen}
      type="button"
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: priority.color }} />
      <div className="py-3 pl-4 pr-3">
        <div className="flex items-start justify-between gap-2">
          <h4 className="line-clamp-2 text-[0.92rem] font-semibold leading-snug text-slate-900">{card.title}</h4>
          {card.isMine ? <span className="shrink-0 rounded-md bg-indigo-600 px-1.5 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-white">You</span> : null}
        </div>
        {card.projectName ? (
          <p className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate rounded-md bg-slate-100 px-2 py-0.5 text-[0.7rem] font-medium text-slate-600">
            <svg fill="none" height="11" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="11"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
            <span className="truncate">{card.projectName}</span>
          </p>
        ) : null}
        <div className="mt-2.5 flex items-center gap-2">
          <Avatar name={card.assignedUserName} photo={card.assignedUserPhotoUrl} />
          <span className="min-w-0 truncate text-xs text-slate-500">Assigned to <span className="font-semibold text-slate-800">{card.assignedUserName}</span></span>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[0.68rem] font-semibold">
          <span className="rounded px-2 py-0.5 text-white" style={{ background: status.color }}>{status.label}</span>
          <span className="rounded px-2 py-0.5" style={{ background: `${priority.color}1a`, color: priority.color }}>{priority.label}</span>
          <span className={`rounded px-2 py-0.5 ${card.isOverdue ? "bg-rose-50 text-rose-600" : "bg-slate-100 text-slate-600"}`}>{card.isOverdue ? "⚠ Overdue · " : ""}{dueLabel(card)}</span>
          {!card.canChangeStatus ? <span className="ml-auto text-slate-400" title="View only">🔒</span> : null}
        </div>
      </div>
    </button>
  );
}

function TaskDetailsModal({ card, canCloseAny, onClose, onUpdated }: { card: TaskBoardCard; canCloseAny: boolean; onClose: () => void; onUpdated: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [closing, setClosing] = useState(false);
  const priority = PRIORITY[card.priority] ?? PRIORITY.MEDIUM;
  const status = STATUS[card.status] ?? STATUS.PENDING;
  const inBacklog = columnOf(card) === "backlog";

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
              {!card.canChangeStatus ? <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-500">🔒 View only</span> : null}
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
          {!card.canChangeStatus && !canCloseAny ? <p className="mr-auto text-xs text-slate-500">Only {card.assignedUserName} can start or close this task.</p> : null}
          {card.canChangeStatus && inBacklog ? (
            <button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60" disabled={busy} onClick={() => setStatus("IN_PROGRESS")} type="button">▶ Start task</button>
          ) : null}
          {card.canChangeStatus && !inBacklog && !closing ? (
            <>
              <button className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-white disabled:opacity-60" disabled={busy} onClick={() => setStatus("PENDING")} type="button">Move back to backlog</button>
              <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60" disabled={busy} onClick={() => setClosing(true)} type="button">✓ Close task</button>
            </>
          ) : null}
          {canCloseAny && !card.canChangeStatus ? (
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
