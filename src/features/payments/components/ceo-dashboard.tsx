"use client";

import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CATEGORY_LABELS, monthlyInr, summarize, type FinanceEntryView } from "@/features/finance/calc";
import type { SkydoInvoiceView } from "@/features/finance/page-data";
import { buildPaymentRows } from "@/features/payments/components/payment-ledger";
import type { ClientPaymentEntry } from "@/features/payments/types";

// Reference categorical palette, fixed order (validated light-mode steps).
const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const GRID = "#e2e8f0";
const AXIS = "#64748b";

const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const short = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(1)}Cr`;
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(1)}L`;
  if (a >= 1e3) return `₹${Math.round(v / 1e3)}K`;
  return `₹${Math.round(v)}`;
};
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthLabel = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-IN", { month: "short", year: "2-digit" });
};

type Props = {
  entries: FinanceEntryView[];
  skydo: SkydoInvoiceView[];
  payments: ClientPaymentEntry[];
  projects: { id: string; name: string }[];
  activeClients: number;
};

/** CEO view at the top of Payments: P&L at a glance, money actually received, who owes what. */
export function CeoDashboard({ entries, skydo, payments, projects, activeClients }: Props) {
  const today = new Date().toISOString().slice(0, 10);
  const s = summarize(entries);
  const rows = useMemo(() => buildPaymentRows(skydo, payments, projects, today), [skydo, payments, projects, today]);

  // Last 12 months of money actually received (Skydo after fee + manual records).
  const monthly = useMemo(() => {
    const now = new Date();
    const keys = Array.from({ length: 12 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)));
    const totals = new Map(keys.map((k) => [k, 0]));
    for (const r of rows) if (r.kind === "RECEIVED" && totals.has(r.date.slice(0, 7))) totals.set(r.date.slice(0, 7), (totals.get(r.date.slice(0, 7)) ?? 0) + r.amountInr);
    return keys.map((k) => ({ key: k, label: monthLabel(k), received: Math.round(totals.get(k) ?? 0) }));
  }, [rows]);
  const thisMonth = monthly.at(-1)?.received ?? 0;
  const lastMonth = monthly.at(-2)?.received ?? 0;
  const mom = lastMonth ? ((thisMonth - lastMonth) / lastMonth) * 100 : null;
  const avg3 = monthly.slice(-4, -1).reduce((t, m) => t + m.received, 0) / 3;

  // Where each month's revenue goes: expense categories + what is left as profit.
  const split = useMemo(() => {
    const byCat = new Map<string, number>();
    for (const e of entries) if (e.active && e.kind === "EXPENSE") byCat.set(e.category, (byCat.get(e.category) ?? 0) + monthlyInr(e));
    const slices = [...byCat.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ name: CATEGORY_LABELS[c as FinanceEntryView["category"]] ?? c, value: Math.round(v) }));
    if (s.net > 0) slices.unshift({ name: "Net profit", value: Math.round(s.net) });
    return slices;
  }, [entries, s.net]);
  const margin = s.monthlyRevenue ? (s.net / s.monthlyRevenue) * 100 : 0;

  // Client-wise money received in the last 6 months.
  const clients = useMemo(() => {
    const since = monthly[6]?.key ?? "";
    const m = new Map<string, number>();
    for (const r of rows) if (r.kind === "RECEIVED" && r.date.slice(0, 7) >= since) m.set(r.client, (m.get(r.client) ?? 0) + r.amountInr);
    const sorted = [...m.entries()].sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 7).map(([name, value]) => ({ name, value: Math.round(value) }));
    const rest = sorted.slice(7).reduce((t, [, v]) => t + v, 0);
    if (rest > 0) top.push({ name: "Other", value: Math.round(rest) });
    return top;
  }, [rows, monthly]);

  const pendingRows = rows.filter((r) => r.kind === "PENDING").sort((a, b) => a.date.localeCompare(b.date));
  const pendingTotal = pendingRows.reduce((t, r) => t + r.amountInr, 0);
  const overdue = pendingRows.filter((r) => r.overdue);
  const revenueByClient = entries.filter((e) => e.active && e.kind === "REVENUE" && monthlyInr(e) > 0).map((e) => ({ name: e.name, value: monthlyInr(e), category: e.category })).sort((a, b) => b.value - a.value);

  return (
    <div className="space-y-4 px-3 pb-6 pt-4 sm:px-7">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600">CEO dashboard</p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Company money at a glance</h2>
        <p className="mt-1 text-sm text-slate-500">Monthly P&amp;L Profit &amp; Loss entries se. &quot;Received&quot; asli paisa hai jo bank mein aaya (Skydo fee + GST ke baad, plus manual payments).</p>
      </div>

      {overdue.length ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm">
          <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white">! Overdue</span>
          <span className="font-semibold text-rose-900">{overdue.length} payment{overdue.length > 1 ? "s" : ""} overdue · {overdue.some((r) => r.estimate) ? "≈ " : ""}{inr(overdue.reduce((t, r) => t + r.amountInr, 0))}</span>
          <span className="text-rose-800">{overdue.map((r) => `${r.client} (${r.estimate ? "≈ " : ""}${inr(r.amountInr)}, due ${r.date})`).join(" · ")}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Monthly revenue" value={inr(s.monthlyRevenue)} sub={`Recurring ${short(s.recurring)} · temporary ${short(s.temporary)}`} />
        <Kpi label="Monthly expenses" value={inr(s.totalExpenses)} sub="Salary, rent, freelancers, misc" />
        <Kpi label="Net profit / month" tone={s.net >= 0 ? "good" : "bad"} value={inr(s.net)} sub={`${margin.toFixed(0)}% margin · bina temporary ${short(s.netRecurringOnly)}`} />
        <Kpi label="Received this month" value={inr(thisMonth)} sub={mom === null ? "Pichhle mahine kuch nahi aaya" : `${mom >= 0 ? "▲" : "▼"} ${Math.abs(mom).toFixed(0)}% vs ${monthly.at(-2)?.label}`} tone={mom === null ? undefined : mom >= 0 ? "good" : "bad"} />
        <Kpi label="To collect" value={`${pendingRows.some((r) => r.estimate) ? "≈ " : ""}${inr(pendingTotal + s.oneTimePending)}`} sub={`${pendingRows.length} invoices + one-time ${short(s.oneTimePending)}`} tone={overdue.length ? "bad" : undefined} />
        <Kpi label="Active clients" value={String(activeClients)} sub={`${revenueByClient.filter((r) => r.category !== "PROSPECT").length} paying in P&L`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-2" title="Har mahine ka revenue kahan jaata hai" subtitle={`Monthly revenue ${inr(s.monthlyRevenue)}`}>
          {split.length ? (
            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <div className="relative h-56 w-56 shrink-0">
                <ResponsiveContainer height="100%" width="100%">
                  <PieChart>
                    <Pie data={split} dataKey="value" innerRadius="62%" isAnimationActive={false} nameKey="name" outerRadius="100%" paddingAngle={1} stroke="#ffffff" strokeWidth={2}>
                      {split.map((d, i) => <Cell fill={SERIES[i % SERIES.length]} key={d.name} />)}
                    </Pie>
                    <Tooltip formatter={(v) => inr(Number(v))} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className={`text-2xl font-semibold ${s.net >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{margin.toFixed(0)}%</span>
                  <span className="text-xs text-slate-500">{s.net >= 0 ? "profit margin" : "loss"}</span>
                </div>
              </div>
              <ul className="w-full space-y-2 text-sm">
                {split.map((d, i) => (
                  <li className="flex items-center justify-between gap-3" key={d.name}>
                    <span className="flex items-center gap-2 text-slate-700"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[i % SERIES.length] }} />{d.name}</span>
                    <span className="font-medium text-slate-900">{inr(d.value)} <span className="text-xs text-slate-500">{s.monthlyRevenue ? `${((d.value / s.monthlyRevenue) * 100).toFixed(0)}%` : ""}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          ) : <Empty />}
        </Card>

        <Card className="xl:col-span-3" title="Har mahine kitna paisa aaya" subtitle={`Last 12 months · 3-month average ${inr(avg3)} · dashed line = monthly expenses`}>
          <div className="h-64">
            <ResponsiveContainer height="100%" width="100%">
              <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis axisLine={false} dataKey="label" tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} />
                <YAxis axisLine={false} tick={{ fill: AXIS, fontSize: 11 }} tickFormatter={short} tickLine={false} width={56} />
                <Tooltip cursor={{ fill: "#f1f5f9" }} formatter={(v) => [inr(Number(v)), "Received"]} />
                {s.totalExpenses ? <ReferenceLine stroke={AXIS} strokeDasharray="4 4" y={s.totalExpenses} /> : null}
                <Bar dataKey="received" fill={SERIES[0]} isAnimationActive={false} maxBarSize={28} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Client-wise paisa aaya" subtitle="Last 6 months, bank mein">
          {clients.length ? (
            <div style={{ height: Math.max(160, clients.length * 34) }}>
              <ResponsiveContainer height="100%" width="100%">
                <BarChart data={clients} layout="vertical" margin={{ top: 0, right: 56, left: 0, bottom: 0 }}>
                  <XAxis hide type="number" />
                  <YAxis axisLine={false} dataKey="name" tick={{ fill: "#334155", fontSize: 12 }} tickLine={false} type="category" width={120} />
                  <Tooltip cursor={{ fill: "#f1f5f9" }} formatter={(v) => [inr(Number(v)), "Received"]} />
                  <Bar dataKey="value" fill={SERIES[0]} isAnimationActive={false} label={{ position: "right", formatter: (v: unknown) => short(Number(v)), fill: "#334155", fontSize: 11 }} maxBarSize={18} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty />}
        </Card>

        <Card title="Monthly revenue by client" subtitle="Profit & Loss entries se">
          <ul className="divide-y divide-slate-100 text-sm">
            {revenueByClient.map((r) => (
              <li className="flex items-center justify-between py-2" key={r.name}>
                <span className="text-slate-700">{r.name} <span className="text-xs text-slate-400">{CATEGORY_LABELS[r.category]}</span></span>
                <span className="font-medium text-slate-900">{inr(r.value)}</span>
              </li>
            ))}
            {revenueByClient.length === 0 ? <li className="py-4 text-center text-slate-500">Koi revenue entry nahi.</li> : null}
          </ul>
        </Card>

        <Card title="Kisse paisa lena baaki hai" subtitle={`${pendingRows.length} invoices`}>
          <ul className="divide-y divide-slate-100 text-sm">
            {pendingRows.map((r) => (
              <li className="flex items-center justify-between py-2" key={r.key}>
                <span className="text-slate-700">{r.client}<span className={`ml-2 text-xs ${r.overdue ? "font-semibold text-rose-700" : "text-slate-400"}`}>{r.overdue ? "! overdue · " : "due "}{r.date}</span></span>
                <span className="font-medium text-slate-900">{r.estimate ? "≈ " : ""}{inr(r.amountInr)}</span>
              </li>
            ))}
            {s.oneTimePending ? <li className="flex items-center justify-between py-2"><span className="text-slate-700">One-time projects <span className="text-xs text-slate-400">P&amp;L</span></span><span className="font-medium text-slate-900">{inr(s.oneTimePending)}</span></li> : null}
            {pendingRows.length === 0 && !s.oneTimePending ? <li className="py-4 text-center text-slate-500">Sab paisa aa chuka hai.</li> : null}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-rose-700" : "text-slate-950"}`}>{value}</p>
      <p className="mt-1 text-xs text-slate-500">{sub}</p>
    </div>
  );
}

function Card({ title, subtitle, className = "", children }: { title: string; subtitle?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}>
      <h3 className="font-semibold text-slate-900">{title}</h3>
      {subtitle ? <p className="mb-3 text-xs text-slate-500">{subtitle}</p> : null}
      {children}
    </section>
  );
}

function Empty() {
  return <p className="py-8 text-center text-sm text-slate-500">Abhi data nahi hai.</p>;
}
