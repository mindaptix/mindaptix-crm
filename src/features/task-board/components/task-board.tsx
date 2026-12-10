"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewTask, updateTaskStatus } from "@/features/dashboard/actions/tasks";
import { emitDashboardSync } from "@/features/dashboard/lib/live-sync";
import { formatTaskDeadline } from "@/features/tasks/deadline";
import type { BoardColumnKey, BoardData, BoardTask } from "@/features/task-board/server/board-data";

const COLUMNS: { key: BoardColumnKey; label: string; hint: string; color: string }[] = [
  { key: "BACKLOG", label: "Backlog", hint: "Nobody is working on these yet", color: "#94a3b8" },
  { key: "IN_PROGRESS", label: "In progress", hint: "Who is working on what right now", color: "#fdab3d" },
  { key: "REVIEW", label: "Awaiting review", hint: "Closure requested, waiting for approval", color: "#579bfc" },
  { key: "DONE", label: "Done", hint: "Closed in the last 7 days", color: "#00c875" },
];

const PRIORITY: Record<string, { label: string; color: string }> = {
  HIGH: { label: "High", color: "#e2445c" },
  MEDIUM: { label: "Medium", color: "#fdab3d" },
  LOW: { label: "Low", color: "#a1a1aa" },
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Not started",
  REJECTED: "Sent back",
  IN_PROGRESS: "Working on it",
  COMPLETED: "Awaiting review",
  CLOSED: "Done",
};

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

function avatarColor(id: string) {
  const palette = ["#579bfc", "#a25ddc", "#00c875", "#fdab3d", "#e2445c", "#037f4c", "#ff642e", "#66ccff"];
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

function Avatar({ person, size = 24 }: { person: BoardTask["assignee"]; size?: number }) {
  return person.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={person.name} className="rounded-full object-cover" height={size} src={person.photo} style={{ width: size, height: size }} width={size} />
  ) : (
    <span className="inline-flex items-center justify-center rounded-full font-semibold text-white" style={{ width: size, height: size, background: avatarColor(person.id), fontSize: size * 0.4 }}>
      {initials(person.name)}
    </span>
  );
}

function shortDeadline(iso: string | null) {
  if (!iso) return "No deadline";
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

function TaskCard({ task, onOpen }: { task: BoardTask; onOpen: () => void }) {
  const p = PRIORITY[task.priority] ?? PRIORITY.MEDIUM;
  return (
    <button
      className={`w-full rounded-lg border bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${task.isMine ? "border-indigo-300 ring-1 ring-indigo-100" : "border-slate-200"}`}
      onClick={onOpen}
      type="button"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 text-sm font-medium text-slate-800">{task.title}</p>
        <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} title={`${p.label} priority`} />
      </div>
      {task.labels.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {task.labels.map((l) => (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600" key={l}>{l}</span>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <Avatar person={task.assignee} size={22} />
          <span className="truncate text-xs text-slate-600">{task.isMine ? "You" : task.assignee.name}</span>
        </span>
        <span className={`shrink-0 text-[11px] font-medium ${task.overdue ? "text-red-600" : "text-slate-500"}`}>
          {task.overdue ? "Overdue · " : ""}{shortDeadline(task.deadlineAt)}
        </span>
      </div>
      {task.status === "REJECTED" && <p className="mt-2 text-[11px] font-medium text-red-600">Sent back for changes</p>}
    </button>
  );
}

function TaskDrawer({ task, data, onClose }: { task: BoardTask; data: BoardData; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [closing, setClosing] = useState(false);
  const p = PRIORITY[task.priority] ?? PRIORITY.MEDIUM;
  const canStart = task.isMine && (task.status === "PENDING" || task.status === "REJECTED");
  const canRequestClose = task.isMine && (task.status === "PENDING" || task.status === "IN_PROGRESS" || task.status === "REJECTED");
  const canReview = !task.isMine && data.viewer.canReview && task.status === "COMPLETED";

  function run(action: () => Promise<unknown>) {
    setError("");
    startTransition(async () => {
      try {
        await action();
        emitDashboardSync("task-updated");
        router.refresh();
        onClose();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong.");
      }
    });
  }

  function statusForm(status: string, extra?: FormData) {
    const fd = extra ?? new FormData();
    fd.set("taskId", task.id);
    fd.set("status", status);
    return fd;
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30" onClick={onClose}>
      <aside className="flex h-full w-full max-w-lg flex-col overflow-y-auto bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-5">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{STATUS_LABEL[task.status] ?? task.status}</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">{task.title}</h2>
          </div>
          <button aria-label="Close" className="rounded-md px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose} type="button">✕</button>
        </div>

        <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-3 border-b border-slate-200 p-5 text-sm">
          <dt className="text-slate-500">Assigned to</dt>
          <dd className="flex items-center gap-2 text-slate-800"><Avatar person={task.assignee} />{task.assignee.name}{task.isMine ? " (you)" : ""}</dd>
          <dt className="text-slate-500">Assigned by</dt>
          <dd className="text-slate-800">{task.assignedBy || "—"}</dd>
          <dt className="text-slate-500">Priority</dt>
          <dd><span className="rounded px-2 py-0.5 text-xs font-semibold text-white" style={{ background: p.color }}>{p.label}</span></dd>
          <dt className="text-slate-500">Deadline</dt>
          <dd className={task.overdue ? "font-medium text-red-600" : "text-slate-800"}>{task.deadlineAt ? formatTaskDeadline(task.deadlineAt) : "No deadline"}{task.overdue ? " · overdue" : ""}</dd>
          {task.labels.length > 0 && (<><dt className="text-slate-500">Labels</dt><dd className="text-slate-800">{task.labels.join(", ")}</dd></>)}
        </dl>

        <section className="space-y-5 p-5 text-sm">
          <div>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Details</h3>
            <p className="whitespace-pre-wrap text-slate-700">{task.description || "No description."}</p>
          </div>
          {task.checklist.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Checklist</h3>
              <ul className="space-y-1">
                {task.checklist.map((c, i) => (
                  <li className={c.completed ? "text-slate-400 line-through" : "text-slate-700"} key={i}>{c.completed ? "☑" : "☐"} {c.title}</li>
                ))}
              </ul>
            </div>
          )}
          {task.completionNote && (
            <div>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Completion note</h3>
              <p className="whitespace-pre-wrap text-slate-700">{task.completionNote}</p>
            </div>
          )}
          {task.attachments.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Attachments</h3>
              <ul className="space-y-1">
                {task.attachments.map((a) => (
                  <li key={a.url}><a className="text-indigo-600 hover:underline" href={a.url} rel="noreferrer" target="_blank">{a.name}</a></li>
                ))}
              </ul>
            </div>
          )}
          {task.comments.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Comments</h3>
              <ul className="space-y-2">
                {task.comments.map((c, i) => (
                  <li className="rounded-md bg-slate-50 p-2" key={i}>
                    <p className="text-xs font-semibold text-slate-600">{c.userName} <span className="font-normal text-slate-400">{shortDeadline(c.createdAt)}</span></p>
                    <p className="text-slate-700">{c.message}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <div className="mt-auto space-y-3 border-t border-slate-200 p-5">
          {error && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          {!task.isMine && !canReview && (
            <p className="text-xs text-slate-500">This task is assigned to {task.assignee.name}. Only they can start or close it.</p>
          )}
          {canStart && (
            <button className="w-full rounded-md bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-60" disabled={pending} onClick={() => run(() => updateTaskStatus(statusForm("IN_PROGRESS")))} type="button">
              Start working
            </button>
          )}
          {canRequestClose && !closing && (
            <button className="w-full rounded-md border border-emerald-500 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60" disabled={pending} onClick={() => setClosing(true)} type="button">
              Close task (send for approval)
            </button>
          )}
          {canRequestClose && closing && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                const fd = statusForm("COMPLETED", new FormData(e.currentTarget));
                run(() => updateTaskStatus(fd));
              }}
            >
              <textarea className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500" maxLength={1000} name="completionNote" placeholder="What exactly did you complete?" required rows={3} />
              <input className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500" name="proofUrls" placeholder={task.hasLinkedRepo ? "Proof links (optional): live page / PR" : "Proof link: live page, PR, doc"} />
              {!task.hasLinkedRepo && (
                <label className="block text-xs text-slate-500">
                  Or a screenshot (image, max 5 MB)
                  <input accept="image/*" className="mt-1 block w-full text-xs" name="proofScreenshot" type="file" />
                </label>
              )}
              <div className="flex gap-2">
                <button className="flex-1 rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60" disabled={pending} type="submit">Send for approval</button>
                <button className="rounded-md px-3 py-2 text-sm text-slate-500 hover:bg-slate-100" onClick={() => setClosing(false)} type="button">Cancel</button>
              </div>
            </form>
          )}
          {canReview && (
            <div className="flex gap-2">
              {data.viewer.canClose && (
                <button className="flex-1 rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60" disabled={pending} onClick={() => run(() => { const fd = new FormData(); fd.set("taskId", task.id); fd.set("action", "ACCEPT"); return reviewTask(fd); })} type="button">
                  Approve &amp; close
                </button>
              )}
              <button className="flex-1 rounded-md border border-red-300 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60" disabled={pending} onClick={() => run(() => { const fd = new FormData(); fd.set("taskId", task.id); fd.set("action", "REJECT"); return reviewTask(fd); })} type="button">
                Send back
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

export function TaskBoard({ data }: { data: BoardData }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [person, setPerson] = useState("ALL");
  const [query, setQuery] = useState("");

  const myTasks = useMemo(() => data.tasks.filter((t) => t.isMine && t.column !== "DONE"), [data.tasks]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.tasks.filter((t) => (person === "ALL" || t.assignee.id === person) && (!q || t.title.toLowerCase().includes(q) || t.assignee.name.toLowerCase().includes(q)));
  }, [data.tasks, person, query]);
  const openTask = data.tasks.find((t) => t.id === openId) ?? null;
  const inProgressPeople = new Set(data.tasks.filter((t) => t.column === "IN_PROGRESS").map((t) => t.assignee.id)).size;

  return (
    <div className="space-y-6 px-3 py-4 sm:px-7">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Task board</h1>
          <p className="text-sm text-slate-500">
            {data.tasks.filter((t) => t.column === "BACKLOG").length} in backlog · {data.tasks.filter((t) => t.column === "IN_PROGRESS").length} in progress across {inProgressPeople} {inProgressPeople === 1 ? "person" : "people"} · {data.tasks.filter((t) => t.overdue).length} overdue
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input className="w-48 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500" onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks or people" value={query} />
          <select className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500" onChange={(e) => setPerson(e.target.value)} value={person}>
            <option value="ALL">Everyone</option>
            {data.people.map((p) => (
              <option key={p.id} value={p.id}>{p.id === data.viewer.id ? `${p.name} (you)` : p.name}</option>
            ))}
          </select>
        </div>
      </header>

      {myTasks.length > 0 && (
        <section className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
          <h2 className="mb-3 text-sm font-semibold text-indigo-900">My tasks <span className="font-normal text-indigo-700">({myTasks.length})</span></h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {myTasks.map((t) => (
              <div key={t.id}>
                <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-indigo-700">{STATUS_LABEL[t.status] ?? t.status}</p>
                <TaskCard onOpen={() => setOpenId(t.id)} task={t} />
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="flex gap-4 overflow-x-auto pb-4">
        {COLUMNS.map((col) => {
          const items = visible.filter((t) => t.column === col.key);
          return (
            <div className="flex w-72 shrink-0 flex-col rounded-xl bg-slate-50" key={col.key}>
              <div className="rounded-t-xl px-3 py-2.5 text-white" style={{ background: col.color }}>
                <p className="text-sm font-semibold">{col.label} <span className="font-normal opacity-90">({items.length})</span></p>
                <p className="text-[11px] opacity-90">{col.hint}</p>
              </div>
              <div className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto p-2">
                {items.length === 0 ? <p className="px-1 py-6 text-center text-xs text-slate-400">Nothing here</p> : items.map((t) => <TaskCard key={t.id} onOpen={() => setOpenId(t.id)} task={t} />)}
              </div>
            </div>
          );
        })}
      </section>

      {openTask && <TaskDrawer data={data} onClose={() => setOpenId(null)} task={openTask} />}
    </div>
  );
}
