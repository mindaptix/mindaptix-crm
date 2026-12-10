"use client";

import { useActionState, useState } from "react";
import { explainTaskDelay } from "@/features/tasks/delay-actions";
import { updateTaskStatus } from "@/features/dashboard/actions/tasks";

type OverdueTask = { id: string; title: string; deadlineAt: string; timesExtended: number };

function istParts(offsetDays: number) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function formatIst(iso: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) + " IST";
}

/**
 * Blocking popup: while any assigned task is past its deadline, the employee must write why
 * and commit to a new deadline. It cannot be closed until every overdue task is answered.
 */
export function OverdueTaskGate({ tasks }: { tasks: OverdueTask[] }) {
  const [done, setDone] = useState<string[]>([]);
  const pending = tasks.filter((t) => !done.includes(t.id));
  if (pending.length === 0) return null;

  return (
    <div aria-modal="true" className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/70 p-3" role="dialog">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="rounded-t-2xl bg-rose-600 px-6 py-5 text-white">
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-rose-100">Action required</p>
          <h2 className="mt-1 text-2xl font-bold">⚠ {pending.length === 1 ? "Ek task ki deadline nikal gayi hai" : `${pending.length} tasks ki deadline nikal gayi hai`}</h2>
          <p className="mt-1 text-sm text-rose-50">Har task ke liye likho ki kyu complete nahi hua, aur nayi deadline do ki kab tak hoga. Ye bhare bina aage kaam nahi kar paoge. Aapka reason Super Admin ko jayega.</p>
        </div>
        <div className="divide-y divide-slate-200">
          {pending.map((t) => <DelayForm key={t.id} onDone={() => setDone((d) => [...d, t.id])} task={t} />)}
        </div>
      </div>
    </div>
  );
}

function DelayForm({ task, onDone }: { task: OverdueTask; onDone: () => void }) {
  const [state, action, saving] = useActionState(async (prev: { error?: string; success?: string }, formData: FormData) => {
    const result = await explainTaskDelay(prev, formData);
    if (result.success) onDone();
    return result;
  }, {});

  return (
    <form action={action} className="space-y-3 px-6 py-5">
      <input name="taskId" type="hidden" value={task.id} />
      <div>
        <p className="text-base font-semibold text-slate-900">{task.title}</p>
        <p className="text-sm font-medium text-rose-700">Deadline thi: {formatIst(task.deadlineAt)}{task.timesExtended ? ` · ${task.timesExtended} baar pehle badli ja chuki hai` : ""}</p>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-semibold text-slate-800">Kyu complete nahi hua? *</span>
        <textarea className="w-full rounded-lg border-2 border-rose-200 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none" maxLength={500} minLength={10} name="reason" placeholder="Saaf reason likho, jaise: client se login details nahi mili, ya API ka kaam expected se lamba chala…" required rows={3} />
      </label>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-slate-800">Nayi deadline (date) *</span>
          <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={istParts(1)} max={istParts(30)} min={istParts(0)} name="newDate" required type="date" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-slate-800">Time (IST) *</span>
          <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue="18:00" name="newTime" required type="time" />
        </label>
        <button className="rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={saving} type="submit">{saving ? "Saving…" : "Submit"}</button>
      </div>
      {state.error ? <p className="text-sm font-medium text-rose-600">{state.error}</p> : null}
      <MarkDoneButton onDone={onDone} taskId={task.id} />
    </form>
  );
}

/** For work that is actually finished: sends it for review instead of asking for a new deadline. */
function MarkDoneButton({ taskId, onDone }: { taskId: string; onDone: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <p className="text-xs text-slate-500">
      Kaam ho chuka hai?{" "}
      <button className="font-semibold text-indigo-700 underline disabled:opacity-50" disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        const fd = new FormData(); fd.set("taskId", taskId); fd.set("status", "COMPLETED");
        try { const result = await updateTaskStatus(fd); if (!result.ok) throw new Error(result.error); onDone(); } catch (e) { setError(e instanceof Error ? e.message : "Could not update."); } finally { setBusy(false); }
      }} type="button">Complete mark karke review ke liye bhejo</button>
      {error ? <span className="ml-2 text-rose-600">{error}</span> : null}
    </p>
  );
}
