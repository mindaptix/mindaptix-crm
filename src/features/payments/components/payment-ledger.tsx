"use client";

import { useMemo, useState } from "react";
import { inrRates } from "@/features/finance/components/skydo-section";
import type { SkydoInvoiceView } from "@/features/finance/page-data";
import type { ClientPaymentEntry } from "@/features/payments/types";

export type PaymentRow = {
  key: string;
  date: string; // YYYY-MM-DD: paid date for money received, due date for money pending
  client: string;
  project: string;
  ref: string;
  source: "Skydo" | "Manual";
  kind: "RECEIVED" | "PENDING";
  amountInr: number;
  estimate: boolean;
  overdue: boolean;
};

/** Every client payment as INR rows: received on its paid date, pending on its due date. */
export function buildPaymentRows(skydo: SkydoInvoiceView[], payments: ClientPaymentEntry[], projects: { id: string; name: string }[], today: string): PaymentRow[] {
    const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? "";
    const rate = inrRates(skydo);
    const out: PaymentRow[] = [];
    for (const i of skydo) {
      const base = { client: i.clientName, project: projectName(i.projectId), ref: i.invoiceNo, source: "Skydo" as const };
      const got = i.inrReceived > 0 ? i.inrReceived : i.currency === "INR" ? i.amount - i.outstanding : 0;
      if (got > 0) out.push({ ...base, key: `s-${i.invoiceNo}`, date: i.paidDate || i.invoiceDate || i.dueDate, kind: "RECEIVED", amountInr: got, estimate: false, overdue: false });
      if (i.outstanding > 0) out.push({ ...base, key: `sp-${i.invoiceNo}`, date: i.dueDate || i.invoiceDate, kind: "PENDING", amountInr: i.outstanding * rate(i.currency), estimate: i.currency !== "INR", overdue: Boolean(i.dueDate && i.dueDate < today) });
    }
    for (const p of payments) {
      const base = { client: p.clientName, project: p.projectName || projectName(p.projectId), ref: p.invoiceNumber || "—", source: "Manual" as const };
      if (p.transactions.length) {
        for (const t of p.transactions) out.push({ ...base, key: `t-${t.id}`, date: t.txDate.slice(0, 10), kind: "RECEIVED", amountInr: t.txAmount, estimate: false, overdue: false });
      } else if (p.receivedAmount > 0) {
        out.push({ ...base, key: `m-${p.id}`, date: (p.receivedDate || p.createdAt).slice(0, 10), kind: "RECEIVED", amountInr: p.receivedAmount, estimate: false, overdue: false });
      }
      if (p.balanceDue > 0) out.push({ ...base, key: `mp-${p.id}`, date: p.dueDate.slice(0, 10), kind: "PENDING", amountInr: p.balanceDue, estimate: false, overdue: Boolean(p.dueDate && p.dueDate.slice(0, 10) < today) });
    }
    return out.filter((r) => r.date).sort((a, b) => b.date.localeCompare(a.date));
}

const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const monthLabel = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-IN", { month: "short", year: "numeric" });
};

/** One INR ledger of every client payment (Skydo + manual records), filterable by month or date range. */
export function PaymentLedger({ skydo, payments, projects }: { skydo: SkydoInvoiceView[]; payments: ClientPaymentEntry[]; projects: { id: string; name: string }[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const rows = useMemo(() => buildPaymentRows(skydo, payments, projects, today), [skydo, payments, projects, today]);

  const months = useMemo(() => [...new Set(rows.map((r) => r.date.slice(0, 7)))].sort().reverse(), [rows]);
  const clients = useMemo(() => [...new Set(rows.map((r) => r.client))].sort(), [rows]);
  const [month, setMonth] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [client, setClient] = useState("");
  const [kind, setKind] = useState<"" | PaymentRow["kind"]>("");

  const shown = rows.filter((r) =>
    (!month || r.date.startsWith(month)) && (!from || r.date >= from) && (!to || r.date <= to) && (!client || r.client === client) && (!kind || r.kind === kind));
  const received = shown.filter((r) => r.kind === "RECEIVED").reduce((s, r) => s + r.amountInr, 0);
  const pending = shown.filter((r) => r.kind === "PENDING").reduce((s, r) => s + r.amountInr, 0);
  const byMonth = useMemo(() => {
    const m = new Map<string, { received: number; pending: number }>();
    for (const r of shown) {
      const k = r.date.slice(0, 7);
      const v = m.get(k) ?? { received: 0, pending: 0 };
      if (r.kind === "RECEIVED") v.received += r.amountInr; else v.pending += r.amountInr;
      m.set(k, v);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [shown]);
  const clear = () => { setMonth(""); setFrom(""); setTo(""); setClient(""); setKind(""); };
  const field = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

  return (
    <section className="mx-3 mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:mx-7">
      <div className="border-b border-slate-200 px-5 py-4">
        <h2 className="font-semibold text-slate-900">Saare client payments (INR)</h2>
        <p className="text-xs text-slate-500">Skydo (fee + GST katne ke baad) aur manual records, dono yahan. Received paid date se, pending due date se filter hota hai.</p>
      </div>
      <div className="grid gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 sm:grid-cols-3 lg:grid-cols-6">
        <label className="text-xs font-medium text-slate-700">Month
          <select className={field} onChange={(e) => { setMonth(e.target.value); setFrom(""); setTo(""); }} value={month}>
            <option value="">All months</option>
            {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-700">From date<input className={field} onChange={(e) => { setFrom(e.target.value); setMonth(""); }} type="date" value={from} /></label>
        <label className="text-xs font-medium text-slate-700">To date<input className={field} onChange={(e) => { setTo(e.target.value); setMonth(""); }} type="date" value={to} /></label>
        <label className="text-xs font-medium text-slate-700">Client
          <select className={field} onChange={(e) => setClient(e.target.value)} value={client}>
            <option value="">All clients</option>
            {clients.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-700">Type
          <select className={field} onChange={(e) => setKind(e.target.value as "" | PaymentRow["kind"])} value={kind}>
            <option value="">Received + pending</option>
            <option value="RECEIVED">Sirf received</option>
            <option value="PENDING">Sirf pending</option>
          </select>
        </label>
        <div className="flex items-end"><button className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700" onClick={clear} type="button">Clear filters</button></div>
      </div>
      <div className="grid gap-3 px-5 py-4 sm:grid-cols-3">
        <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xs font-medium text-emerald-700">Received</p><p className="mt-1 text-xl font-semibold text-emerald-900">{inr(received)}</p></div>
        <div className="rounded-lg bg-amber-50 p-3"><p className="text-xs font-medium text-amber-700">Pending</p><p className="mt-1 text-xl font-semibold text-amber-900">{shown.some((r) => r.estimate) ? "≈ " : ""}{inr(pending)}</p></div>
        <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-medium text-slate-600">Entries</p><p className="mt-1 text-xl font-semibold text-slate-900">{shown.length}</p></div>
      </div>
      {byMonth.length > 1 ? (
        <div className="overflow-x-auto px-5 pb-4">
          <table className="min-w-full text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="py-2 font-medium">Month</th><th className="py-2 font-medium">Received</th><th className="py-2 font-medium">Pending</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {byMonth.map(([m, v]) => (
                <tr className="cursor-pointer hover:bg-slate-50" key={m} onClick={() => { setMonth(m); setFrom(""); setTo(""); }}>
                  <td className="py-2 font-medium text-indigo-700">{monthLabel(m)}</td>
                  <td className="py-2 text-emerald-700">{v.received ? inr(v.received) : "—"}</td>
                  <td className="py-2 text-amber-700">{v.pending ? inr(v.pending) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <div className="overflow-x-auto border-t border-slate-200">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr>{["Date", "Client", "Project", "Invoice", "Source", "Received", "Pending"].map((h) => <th className="px-4 py-2 font-medium" key={h}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((r) => (
              <tr key={r.key}>
                <td className={`px-4 py-2 ${r.overdue ? "font-semibold text-rose-700" : "text-slate-600"}`}>{r.date}{r.overdue ? " · overdue" : ""}</td>
                <td className="px-4 py-2 font-medium text-slate-800">{r.client}</td>
                <td className="px-4 py-2 text-slate-600">{r.project || "—"}</td>
                <td className="px-4 py-2 text-slate-600">{r.ref}</td>
                <td className="px-4 py-2 text-slate-500">{r.source}</td>
                <td className="px-4 py-2 text-emerald-700">{r.kind === "RECEIVED" ? inr(r.amountInr) : ""}</td>
                <td className="px-4 py-2 font-semibold text-amber-700">{r.kind === "PENDING" ? `${r.estimate ? "≈ " : ""}${inr(r.amountInr)}` : ""}</td>
              </tr>
            ))}
            {shown.length === 0 ? <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={7}>Is filter mein koi payment nahi.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
