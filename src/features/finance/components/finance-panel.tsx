"use client";

import { useActionState, useState } from "react";
import { deleteFinanceEntry, importFinanceCsv, saveFinanceEntry } from "@/features/dashboard/actions/finance";
import { SkydoSection } from "@/features/finance/components/skydo-section";
import { CATEGORY_LABELS, formatInr, monthlyInr, summarize, type FinanceEntryView } from "@/features/finance/calc";

const REVENUE_SECTIONS: FinanceEntryView["category"][] = ["RECURRING", "TEMPORARY", "ONE_TIME", "PROSPECT"];
const EXPENSE_SECTIONS: FinanceEntryView["category"][] = ["SALARY", "RENT", "FREELANCER", "MISC"];

type ProjectOption = { id: string; name: string };

export function FinancePanel({ entries, skydoInvoices, projects }: { entries: FinanceEntryView[]; skydoInvoices: Parameters<typeof SkydoSection>[0]["invoices"]; projects: ProjectOption[] }) {
  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? "";
  const [editing, setEditing] = useState<FinanceEntryView | "new" | null>(null);
  const [importState, importAction, importing] = useActionState(importFinanceCsv, {});
  const s = summarize(entries);

  return (
    <div className="space-y-5 px-3 py-3 sm:px-7 sm:py-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-indigo-600">Super Admin</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">Profit &amp; Loss</h1>
            <p className="mt-1 text-sm text-slate-500">Monthly revenue vs expenses. One-time projects are shown as pending money, not monthly income.</p>
          </div>
          <button className="rounded-md bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white" onClick={() => setEditing("new")} type="button">Add entry</button>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <form action={importAction} className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">{entries.length === 0 ? "No finance data yet. Import the starting CSV:" : "Import / update from CSV:"}</span>
          <input accept=".csv,text/csv" className="text-xs" name="file" required type="file" />
          <button className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50" disabled={importing} type="submit">{importing ? "Importing…" : "Import CSV"}</button>
        </form>
        {importState.error ? <p className="mt-2 text-sm text-rose-600">{importState.error}</p> : null}
        {importState.success ? <p className="mt-2 text-sm text-emerald-600">{importState.success}</p> : null}
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Monthly revenue" value={formatInr(s.monthlyRevenue)} hint={`Recurring ${formatInr(s.recurring)} + temporary ${formatInr(s.temporary)}`} />
        <Stat label="Monthly expenses" value={formatInr(s.totalExpenses)} />
        <Stat label="Monthly net" value={formatInr(s.net)} tone={s.net >= 0 ? "good" : "bad"} hint={`Without temporary clients: ${formatInr(s.netRecurringOnly)}`} />
        <Stat label="One-time pending" value={formatInr(s.oneTimePending)} hint={s.prospect ? `Prospects worth ${formatInr(s.prospect)}/month not counted` : undefined} />
      </section>

      <SkydoSection invoices={skydoInvoices} projects={projects} />

      <EntryTable entries={entries} onEdit={setEditing} projectName={projectName} sections={REVENUE_SECTIONS} title="Revenue" />
      <EntryTable entries={entries} onEdit={setEditing} projectName={projectName} sections={EXPENSE_SECTIONS} title="Expenses" />

      {editing ? <EntryForm entry={editing === "new" ? null : editing} key={editing === "new" ? "new" : editing.id} onClose={() => setEditing(null)} projects={projects} /> : null}
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "good" | "bad" }) {
  const color = tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-rose-600" : "text-slate-900";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${color}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

function EntryTable({ title, sections, entries, onEdit, projectName }: { title: string; sections: FinanceEntryView["category"][]; entries: FinanceEntryView[]; onEdit: (e: FinanceEntryView) => void; projectName: (id: string) => string }) {
  const rows = entries.filter((e) => sections.includes(e.category)).sort((a, b) => sections.indexOf(a.category) - sections.indexOf(b.category));
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-4"><h2 className="font-semibold text-slate-900">{title} ({rows.length})</h2></div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>{["Name", "Type", "Project", "Monthly (₹)", "Details", ""].map((h) => <th className="px-4 py-3 font-medium" key={h}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((e) => (
              <tr className={e.active ? "" : "opacity-50"} key={e.id}>
                <td className="px-4 py-3 font-semibold text-slate-800">{e.name}{e.active ? null : <span className="ml-2 text-xs font-normal text-slate-500">(inactive)</span>}</td>
                <td className="px-4 py-3 text-slate-600">{CATEGORY_LABELS[e.category]}</td>
                <td className="px-4 py-3 text-slate-600">{projectName(e.projectId) || "—"}</td>
                <td className="px-4 py-3 font-medium text-slate-800">{e.category === "ONE_TIME" ? "—" : formatInr(monthlyInr(e))}</td>
                <td className="px-4 py-3 text-slate-600">
                  {e.currency === "USD_HOURLY" ? <span>${e.hourlyUsd}/hr × {e.hoursPerDay}h × {e.daysPerMonth} days − {e.platformFeePercent}% fee @ ₹{e.usdInrRate}</span> : null}
                  {e.category === "ONE_TIME" ? <span>Total {formatInr(e.amountInr)} · received {formatInr(e.receivedInr)} · <b className="text-amber-700">pending {formatInr(Math.max(0, e.amountInr - e.receivedInr))}</b></span> : null}
                  {e.notes ? <p className="text-xs text-slate-500">{e.notes}</p> : null}
                </td>
                <td className="px-4 py-3"><button className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700" onClick={() => onEdit(e)} type="button">Edit</button></td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={6}>Nothing here yet.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function EntryForm({ entry, onClose, projects }: { entry: FinanceEntryView | null; onClose: () => void; projects: ProjectOption[] }) {
  const [state, action, saving] = useActionState(saveFinanceEntry, {});
  const [deleteState, deleteAction, deleting] = useActionState(deleteFinanceEntry, {});
  const [category, setCategory] = useState<FinanceEntryView["category"]>(entry?.category ?? "RECURRING");
  const [currency, setCurrency] = useState<FinanceEntryView["currency"]>(entry?.currency ?? "INR");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between"><h2 className="font-semibold text-slate-900">{entry ? `Edit ${entry.name}` : "Add entry"}</h2><button className="text-sm text-slate-500" onClick={onClose} type="button">Close</button></div>
        <form action={action} className="mt-4 grid gap-3 sm:grid-cols-2">
          <input name="entryId" type="hidden" value={entry?.id ?? ""} />
          <Field defaultValue={entry?.name} label="Name *" name="name" required />
          <label><span className="mb-1 block text-xs font-medium text-slate-700">Type *</span>
            <select className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm" name="category" onChange={(e) => setCategory(e.target.value as FinanceEntryView["category"])} value={category}>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {category !== "ONE_TIME" && ["RECURRING", "TEMPORARY", "PROSPECT"].includes(category) ? (
            <label><span className="mb-1 block text-xs font-medium text-slate-700">Billing</span>
              <select className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm" name="currency" onChange={(e) => setCurrency(e.target.value as FinanceEntryView["currency"])} value={currency}>
                <option value="INR">Fixed ₹ per month</option>
                <option value="USD_HOURLY">USD hourly</option>
              </select>
            </label>
          ) : <input name="currency" type="hidden" value="INR" />}
          {currency === "USD_HOURLY" && category !== "ONE_TIME" ? (
            <>
              <Field defaultValue={entry?.hourlyUsd} label="USD per hour" name="hourlyUsd" type="number" />
              <Field defaultValue={entry?.hoursPerDay} label="Hours per day" name="hoursPerDay" type="number" />
              <Field defaultValue={entry?.daysPerMonth} label="Days per month" name="daysPerMonth" type="number" />
              <Field defaultValue={entry?.platformFeePercent} label="Platform fee %" name="platformFeePercent" type="number" />
              <Field defaultValue={entry?.usdInrRate || 90} label="USD → INR rate" name="usdInrRate" type="number" />
            </>
          ) : (
            <Field defaultValue={entry?.amountInr} label={category === "ONE_TIME" ? "Total project value (₹)" : "Amount per month (₹)"} name="amountInr" type="number" />
          )}
          {category === "ONE_TIME" ? <Field defaultValue={entry?.receivedInr} label="Received so far (₹)" name="receivedInr" type="number" /> : null}
          <label><span className="mb-1 block text-xs font-medium text-slate-700">Project</span>
            <select className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm" defaultValue={entry?.projectId ?? ""} name="projectId">
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input name="active" type="hidden" value="off" /><input defaultChecked={entry?.active ?? true} name="active" type="checkbox" value="on" /> Active (count in totals)</label>
          <label className="sm:col-span-2"><span className="mb-1 block text-xs font-medium text-slate-700">Notes</span><textarea className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" defaultValue={entry?.notes} maxLength={600} name="notes" rows={2} /></label>
          {state.error ? <p className="text-sm text-rose-600 sm:col-span-2">{state.error}</p> : null}
          {state.success ? <p className="text-sm text-emerald-600 sm:col-span-2">{state.success}</p> : null}
          <button className="rounded-md bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={saving} type="submit">{saving ? "Saving…" : "Save"}</button>
        </form>
        {entry ? (
          <form action={deleteAction} className="mt-3">
            <input name="entryId" type="hidden" value={entry.id} />
            <button className="text-xs font-semibold text-rose-700" disabled={deleting} onClick={(e) => { if (!confirm(`Delete ${entry.name}?`)) e.preventDefault(); }} type="submit">Delete entry</button>
            {deleteState.error ? <p className="text-sm text-rose-600">{deleteState.error}</p> : null}
            {deleteState.success ? <p className="text-sm text-emerald-600">{deleteState.success}</p> : null}
          </form>
        ) : null}
      </div>
    </div>
  );
}

function Field({ label, name, defaultValue, required = false, type = "text" }: { label: string; name: string; defaultValue?: string | number; required?: boolean; type?: string }) {
  return (
    <label><span className="mb-1 block text-xs font-medium text-slate-700">{label}</span>
      <input className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm" defaultValue={defaultValue} min={type === "number" ? 0 : undefined} name={name} required={required} step={type === "number" ? "any" : undefined} type={type} />
    </label>
  );
}
