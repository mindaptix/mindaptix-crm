"use client";

import { useActionState, useMemo, useState } from "react";
import { importSkydoCsv, linkSkydoClientToProject } from "@/features/dashboard/actions/finance";

type SkydoInvoice = { invoiceNo: string; clientName: string; status: string; currency: string; amount: number; outstanding: number; invoiceDate: string; dueDate: string; paidDate: string; projectId: string; inrReceived: number };
type ProjectOption = { id: string; name: string };

const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;

/**
 * Everything is shown in INR. Received = what reached the bank after Skydo fee + GST.
 * Pending foreign invoices are estimated in INR from the same currency's past settlements
 * (INR received per unit), since the real figure is only known once Skydo converts it.
 */
export function inrRates(invoices: Array<Pick<SkydoInvoice, "currency" | "inrReceived" | "outstanding" | "amount">>) {
  const totals = new Map<string, { inr: number; amt: number }>();
  for (const i of invoices) {
    if (i.currency === "INR" || i.inrReceived <= 0 || i.outstanding > 0) continue;
    const t = totals.get(i.currency) ?? { inr: 0, amt: 0 };
    t.inr += i.inrReceived; t.amt += i.amount;
    totals.set(i.currency, t);
  }
  return (currency: string) => currency === "INR" ? 1 : (() => { const t = totals.get(currency); return t && t.amt ? t.inr / t.amt : 0; })();
}

/** Client-wise money received (INR, after fees) vs pending, from Skydo invoices. */
export function SkydoSection({ invoices, projects }: { invoices: SkydoInvoice[]; projects: ProjectOption[] }) {
  const [state, action, importing] = useActionState(importSkydoCsv, {});
  const [showAll, setShowAll] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const rate = useMemo(() => inrRates(invoices), [invoices]);
  const received = (i: SkydoInvoice) => i.inrReceived > 0 ? i.inrReceived : i.currency === "INR" ? i.amount - i.outstanding : 0;
  const pendingInr = (i: SkydoInvoice) => i.outstanding * rate(i.currency);
  const isEstimate = (i: SkydoInvoice) => i.outstanding > 0 && i.currency !== "INR";

  const clients = useMemo(() => {
    const map = new Map<string, SkydoInvoice[]>();
    for (const inv of invoices) map.set(inv.clientName || "—", [...(map.get(inv.clientName || "—") ?? []), inv]);
    return [...map.entries()].map(([name, list]) => ({
      name,
      projectId: list.find((i) => i.projectId)?.projectId ?? "",
      count: list.length,
      paid: list.reduce((s, i) => s + received(i), 0),
      pending: list.reduce((s, i) => s + pendingInr(i), 0),
      estimate: list.some(isEstimate),
      overdue: list.some((i) => i.outstanding > 0 && i.dueDate && i.dueDate < today),
      hasPending: list.some((i) => i.outstanding > 0),
      last: list.map((i) => i.paidDate || i.invoiceDate || i.dueDate).sort().at(-1) ?? "",
    })).sort((a, b) => Number(b.hasPending) - Number(a.hasPending) || b.paid - a.paid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoices, today, rate]);

  const totalReceived = invoices.reduce((s, i) => s + received(i), 0);
  const pendingInvoices = invoices.filter((i) => i.outstanding > 0);
  const totalPending = pendingInvoices.reduce((s, i) => s + pendingInr(i), 0);
  const missingInr = invoices.filter((i) => i.outstanding === 0 && i.currency !== "INR" && i.inrReceived <= 0).length;
  const rows = showAll ? invoices : pendingInvoices;

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-semibold text-slate-900">Skydo payments</h2>
          <p className="text-xs text-slate-500">Skydo &gt; Invoices &gt; Download se CSV lo aur yahan import karo. Dobara import karne pe purane invoices update ho jaate hain.</p>
        </div>
        <form action={action} className="flex items-center gap-2">
          <input accept=".csv,text/csv" className="text-xs" name="file" required type="file" />
          <button className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50" disabled={importing} type="submit">{importing ? "Importing…" : "Import Skydo CSV"}</button>
        </form>
      </div>
      {state.error ? <p className="px-5 pt-3 text-sm text-rose-600">{state.error}</p> : null}
      {state.success ? <p className="px-5 pt-3 text-sm text-emerald-600">{state.success}</p> : null}

      {invoices.length === 0 ? <p className="px-5 py-6 text-center text-sm text-slate-500">Abhi koi Skydo data nahi hai.</p> : (
        <>
          <div className="grid gap-3 px-5 py-4 sm:grid-cols-2">
            <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xs font-medium text-emerald-700">Total received</p><p className="mt-1 text-xl font-semibold text-emerald-900">{inr(totalReceived)}</p><p className="text-xs text-emerald-700">Bank mein aaya, Skydo fee + GST katne ke baad{missingInr ? ` · ${missingInr} invoices ka INR data missing` : ""}</p></div>
            <div className="rounded-lg bg-amber-50 p-3"><p className="text-xs font-medium text-amber-700">Pending ({pendingInvoices.length} invoices)</p><p className="mt-1 text-xl font-semibold text-amber-900">{pendingInvoices.some(isEstimate) ? "≈ " : ""}{inr(totalPending)}</p><p className="text-xs text-amber-700">Foreign invoices ka INR andaaza pichhle settlements ke rate se</p></div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr>{["Client", "Project", "Invoices", "Received (₹)", "Pending (₹)", "Last activity"].map((x) => <th className="px-4 py-3 font-medium" key={x}>{x}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {clients.map((c) => (
                  <tr key={c.name}>
                    <td className="px-4 py-3 font-semibold text-slate-800">{c.name}{c.overdue ? <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">Overdue</span> : null}</td>
                    <td className="px-4 py-3"><ProjectLink clientName={c.name} projectId={c.projectId} projects={projects} /></td>
                    <td className="px-4 py-3 text-slate-600">{c.count}</td>
                    <td className="px-4 py-3 text-emerald-700">{c.paid ? inr(c.paid) : "—"}</td>
                    <td className={`px-4 py-3 ${c.hasPending ? "font-semibold text-amber-700" : "text-slate-400"}`}>{c.hasPending ? `${c.estimate ? "≈ " : ""}${inr(c.pending)}` : "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{c.last || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3">
            <h3 className="text-sm font-semibold text-slate-800">{showAll ? `All invoices (${invoices.length})` : `Pending invoices (${pendingInvoices.length})`}</h3>
            <button className="text-xs font-semibold text-indigo-700" onClick={() => setShowAll(!showAll)} type="button">{showAll ? "Sirf pending dikhao" : "Saare invoices dikhao"}</button>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr>{["Invoice", "Client", "Status", "Received (₹)", "Pending (₹)", "Due"].map((x) => <th className="px-4 py-2 font-medium" key={x}>{x}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((i) => (
                  <tr key={i.invoiceNo}>
                    <td className="px-4 py-2 text-slate-700">{i.invoiceNo}</td>
                    <td className="px-4 py-2 text-slate-700">{i.clientName}</td>
                    <td className="px-4 py-2 text-slate-600">{i.status}</td>
                    <td className="px-4 py-2 text-slate-700">{received(i) ? inr(received(i)) : "—"}</td>
                    <td className={`px-4 py-2 ${i.outstanding > 0 ? "font-semibold text-amber-700" : "text-slate-400"}`}>{i.outstanding > 0 ? `${isEstimate(i) ? "≈ " : ""}${inr(pendingInr(i))}` : "—"}</td>
                    <td className={`px-4 py-2 ${i.outstanding > 0 && i.dueDate && i.dueDate < today ? "font-semibold text-rose-700" : "text-slate-600"}`}>{i.dueDate || "—"}</td>
                  </tr>
                ))}
                {rows.length === 0 ? <tr><td className="px-4 py-4 text-center text-slate-500" colSpan={6}>Koi pending invoice nahi.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function ProjectLink({ clientName, projectId, projects }: { clientName: string; projectId: string; projects: ProjectOption[] }) {
  const [state, action, saving] = useActionState(linkSkydoClientToProject, {});
  return (
    <form action={action}>
      <input name="clientName" type="hidden" value={clientName} />
      <select className="max-w-[180px] rounded-md border border-slate-300 px-2 py-1 text-xs disabled:opacity-50" defaultValue={projectId} disabled={saving} name="projectId" onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        <option value="">Link project…</option>
        {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      {state.error ? <p className="text-xs text-rose-600">{state.error}</p> : null}
    </form>
  );
}
