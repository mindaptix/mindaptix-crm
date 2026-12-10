"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CATEGORY_LABELS, monthlyInr, summarize, type FinanceEntryView } from "@/features/finance/calc";
import { buildPaymentRows } from "@/features/payments/payment-rows";
import type { CeoHomeData } from "@/features/dashboard/ceo/ceo-home-data";
import type { CurrentWork } from "@/features/dashboard/shared/current-work";

const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const short = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(1)}Cr`;
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(1)}L`;
  if (a >= 1e3) return `₹${Math.round(v / 1e3)}K`;
  return `₹${Math.round(v)}`;
};
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthLabel = (ym: string) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleString("en-IN", { month: "short" }); };

/** The Super Admin's morning view: money, clients, delivery and team, before the task details. */
export function CeoHome({ data, work, name }: { data: CeoHomeData; work: CurrentWork; name: string }) {
  const today = new Date().toISOString().slice(0, 10);
  const s = summarize(data.finance.entries);
  const rows = useMemo(() => buildPaymentRows(data.finance.skydo, data.payments, data.projectOptions, today), [data, today]);

  const monthly = useMemo(() => {
    const now = new Date();
    const keys = Array.from({ length: 12 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)));
    const t = new Map(keys.map((k) => [k, 0]));
    for (const r of rows) if (r.kind === "RECEIVED" && t.has(r.date.slice(0, 7))) t.set(r.date.slice(0, 7), (t.get(r.date.slice(0, 7)) ?? 0) + r.amountInr);
    return keys.map((k) => ({ key: k, label: monthLabel(k), received: Math.round(t.get(k) ?? 0) }));
  }, [rows]);
  const thisMonth = monthly.at(-1)?.received ?? 0;
  const lastMonth = monthly.at(-2)?.received ?? 0;
  const ytd = monthly.filter((m) => m.key.startsWith(String(new Date().getFullYear()))).reduce((t, m) => t + m.received, 0);
  const dayOfMonth = new Date().getDate();
  const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const pace = dayOfMonth ? (thisMonth / dayOfMonth) * daysInMonth : 0;

  const split = useMemo(() => {
    const byCat = new Map<string, number>();
    for (const e of data.finance.entries) if (e.active && e.kind === "EXPENSE") byCat.set(e.category, (byCat.get(e.category) ?? 0) + monthlyInr(e));
    const slices = [...byCat.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ name: CATEGORY_LABELS[c as FinanceEntryView["category"]] ?? c, value: Math.round(v) }));
    if (s.net > 0) slices.unshift({ name: "Net profit", value: Math.round(s.net) });
    return slices;
  }, [data.finance.entries, s.net]);
  const margin = s.monthlyRevenue ? (s.net / s.monthlyRevenue) * 100 : 0;

  const pending = rows.filter((r) => r.kind === "PENDING").sort((a, b) => a.date.localeCompare(b.date));
  const overduePay = pending.filter((r) => r.overdue);
  const pendingTotal = pending.reduce((t, r) => t + r.amountInr, 0) + s.oneTimePending;
  const topClients = useMemo(() => {
    const since = monthly[9]?.key ?? "";
    const m = new Map<string, number>();
    for (const r of rows) if (r.kind === "RECEIVED" && r.date.slice(0, 7) >= since) m.set(r.client, (m.get(r.client) ?? 0) + r.amountInr);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [rows, monthly]);
  const topMax = topClients[0]?.[1] ?? 1;

  const activeClients = (data.clients.ACTIVE ?? 0) + (data.clients.RECENT ?? 0);
  const team = data.team;
  const teamDone = team.reduce((t, p) => t + p.done30, 0);
  const teamTotal = team.reduce((t, p) => t + p.total30, 0);
  const teamRate = teamTotal ? Math.round((teamDone / teamTotal) * 100) : 0;

  const alerts: Array<{ tone: "red" | "amber"; text: string; href: string }> = [];
  if (overduePay.length) alerts.push({ tone: "red", text: `${overduePay.length} client payment overdue: ${overduePay.map((r) => `${r.client} ${r.estimate ? "≈ " : ""}${short(r.amountInr)}`).join(", ")}`, href: "/dashboard/payments" });
  if (data.tasks.overdue) alerts.push({ tone: "red", text: `${data.tasks.overdue} tasks deadline cross kar chuke hain`, href: "/dashboard/tasks/board" });
  if (data.projects.late.length) alerts.push({ tone: "amber", text: `${data.projects.late.length} projects due date ke baad bhi open: ${data.projects.late.slice(0, 3).map((p) => p.name).join(", ")}${data.projects.late.length > 3 ? "…" : ""}`, href: "/dashboard/projects" });
  if (work.insights.missingDsrPeople.length) alerts.push({ tone: "amber", text: `${work.insights.missingDsrPeople.length} log check-in ke baad DSR nahi bhare: ${work.insights.missingDsrPeople.map((p) => p.name).join(", ")}`, href: "/dashboard/dsr" });
  if (data.verification.suspiciousOpen) alerts.push({ tone: "red", text: `Kryvo ne ${data.verification.suspiciousOpen} completed task suspicious flag kiye hain. Close karne se pehle check karo.`, href: "/dashboard/tasks/board" });
  if (s.net < 0) alerts.push({ tone: "red", text: `Company loss mein hai: ${inr(s.net)} per month`, href: "/dashboard/payments" });

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-5 px-3 pb-2 pt-3 sm:px-7 sm:pt-6">
      <header className="relative overflow-hidden rounded-2xl bg-slate-950 px-6 py-6 text-white sm:px-8">
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-indigo-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-emerald-400/20 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-300">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{greet}, {name.split(" ")[0]}</h1>
            <p className="mt-1 text-sm text-slate-300">Mindaptix aaj kahan khada hai: paisa, clients, delivery aur team.</p>
          </div>
          <div className="flex flex-wrap gap-6">
            <HeroStat label="Is mahine aaya" sub={lastMonth ? `${thisMonth >= lastMonth ? "▲" : "▼"} ${Math.abs(((thisMonth - lastMonth) / lastMonth) * 100).toFixed(0)}% vs last month` : "—"} value={short(thisMonth)} />
            <HeroStat label="Net profit / month" sub={`${margin.toFixed(0)}% margin`} value={short(s.net)} />
            <HeroStat label={`${new Date().getFullYear()} mein ab tak`} sub="bank mein aaya" value={short(ytd)} />
          </div>
        </div>
      </header>

      {alerts.length ? (
        <section aria-label="Alerts" className="grid gap-2 md:grid-cols-2">
          {alerts.map((a) => (
            <Link className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm transition hover:shadow-sm ${a.tone === "red" ? "border-rose-200 bg-rose-50 text-rose-900" : "border-amber-200 bg-amber-50 text-amber-900"}`} href={a.href} key={a.text}>
              <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${a.tone === "red" ? "bg-rose-600" : "bg-amber-500"}`}>!</span>
              <span>{a.text}</span>
            </Link>
          ))}
        </section>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi href="/dashboard/payments" label="Monthly revenue" sub={`Kharcha ${short(s.totalExpenses)}/month`} value={inr(s.monthlyRevenue)} />
        <Kpi href="/dashboard/payments" label="Month-end pace" sub={`Is speed se ${daysInMonth} tareekh tak`} tone={pace >= s.totalExpenses ? "good" : "bad"} value={short(pace)} />
        <Kpi href="/dashboard/payments" label="Lena baaki" sub={`${pending.length} invoices · ${overduePay.length} overdue`} tone={overduePay.length ? "bad" : undefined} value={short(pendingTotal)} />
        <Kpi href="/dashboard/clients" label="Active clients" sub={`${data.clients.PROSPECT ?? 0} prospects · ${(data.clients.INACTIVE ?? 0) + (data.clients.COMPLETED ?? 0)} purane`} value={String(activeClients)} />
        <Kpi href="/dashboard/tasks/board" label="Open tasks" sub={`${data.tasks.dueToday} aaj · ${data.tasks.upcoming} is hafte`} tone={data.tasks.overdue ? "bad" : undefined} value={`${data.tasks.open}`} extra={data.tasks.overdue ? `${data.tasks.overdue} overdue` : undefined} />
        <Kpi href="/dashboard/attendance" label="Team aaj" sub={`${work.insights.onLeave} leave · ${work.insights.unchecked} absent`} value={`${work.insights.checkedIn}/${work.people.length}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel action={<Link className="text-xs font-semibold text-indigo-700 hover:underline" href="/dashboard/payments">Payments dashboard →</Link>} className="xl:col-span-2" subtitle={`Pichhle 12 mahine, bank mein aaya · dashed line = monthly kharcha ${short(s.totalExpenses)}`} title="Revenue trend">
          <div className="h-60">
            <ResponsiveContainer height="100%" width="100%">
              <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#e2e8f0" vertical={false} />
                <XAxis axisLine={false} dataKey="label" tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} />
                <YAxis axisLine={false} tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={short} tickLine={false} width={52} />
                <Tooltip cursor={{ fill: "#f1f5f9" }} formatter={(v) => [inr(Number(v)), "Received"]} />
                {s.totalExpenses ? <ReferenceLine stroke="#64748b" strokeDasharray="4 4" y={s.totalExpenses} /> : null}
                <Bar dataKey="received" fill={SERIES[0]} isAnimationActive={false} maxBarSize={26} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel subtitle={`Har mahine ${inr(s.monthlyRevenue)} kahan jaata hai`} title="Profit & loss">
          <div className="flex items-center gap-4">
            <div className="relative h-40 w-40 shrink-0">
              <ResponsiveContainer height="100%" width="100%">
                <PieChart>
                  <Pie data={split} dataKey="value" innerRadius="64%" isAnimationActive={false} nameKey="name" outerRadius="100%" paddingAngle={1} stroke="#ffffff" strokeWidth={2}>
                    {split.map((d, i) => <Cell fill={SERIES[i % SERIES.length]} key={d.name} />)}
                  </Pie>
                  <Tooltip formatter={(v) => inr(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-xl font-semibold ${s.net >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{margin.toFixed(0)}%</span>
                <span className="text-[11px] text-slate-500">{s.net >= 0 ? "margin" : "loss"}</span>
              </div>
            </div>
            <ul className="w-full space-y-1.5 text-xs">
              {split.map((d, i) => (
                <li className="flex items-center justify-between gap-2" key={d.name}>
                  <span className="flex items-center gap-2 text-slate-700"><span className="h-2 w-2 rounded-sm" style={{ background: SERIES[i % SERIES.length] }} />{d.name}</span>
                  <span className="font-medium text-slate-900">{short(d.value)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
        <Panel action={<Link className="text-xs font-semibold text-indigo-700 hover:underline" href="/dashboard/tasks/board">Tasks →</Link>} subtitle={`Pichhle 30 din: ${teamDone}/${teamTotal} tasks time pe complete · ${teamRate}%`} title="Team scorecard">
          <ul className="space-y-3">
            {team.map((p) => {
              const rate = p.total30 ? Math.round((p.done30 / p.total30) * 100) : null;
              return (
                <li key={p.id}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{p.name}</span>
                    <span className="text-xs text-slate-500">{p.open} open{p.overdue ? <span className="ml-1 font-semibold text-rose-700">· {p.overdue} overdue</span> : null}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${rate === null ? "" : rate >= 80 ? "bg-emerald-500" : rate >= 50 ? "bg-amber-500" : "bg-rose-500"}`} style={{ width: `${rate ?? 0}%` }} /></div>
                    <span className="w-20 shrink-0 whitespace-nowrap text-right text-xs font-medium text-slate-600">{rate === null ? "—" : `${rate}% done`}</span>
                  </div>
                </li>
              );
            })}
            {team.length === 0 ? <li className="py-4 text-center text-sm text-slate-500">Koi task data nahi.</li> : null}
          </ul>
        </Panel>

        <Panel action={<Link className="text-xs font-semibold text-indigo-700 hover:underline" href="/dashboard/tasks/board">Tasks →</Link>} subtitle={`Kryvo AI · pichhle 30 din ke completed tasks`} title="Work verification">
          <div className="grid grid-cols-3 gap-2">
            {([["Verified", data.verification.counts.VERIFIED, "text-emerald-700"], ["Needs review", data.verification.counts.NEEDS_REVIEW, "text-amber-700"], ["Suspicious", data.verification.counts.SUSPICIOUS, "text-rose-700"]] as const).map(([label, v, c]) => (
              <div className="rounded-lg bg-slate-50 px-3 py-2" key={label}><p className="text-[11px] text-slate-500">{label}</p><p className={`text-lg font-semibold ${c}`}>{v ?? 0}</p></div>
            ))}
          </div>
          {data.verification.counts.PENDING ? <p className="mt-2 text-xs text-slate-500">{data.verification.counts.PENDING} abhi check ho rahe hain ya check fail hua.</p> : null}
          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Manual review chahiye</p>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {data.verification.flagged.map((t) => (
              <li className="py-2" key={t.id}>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium text-slate-800">{t.title}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${t.status === "SUSPICIOUS" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{t.status === "SUSPICIOUS" ? "Suspicious" : "Review"}{t.score !== null ? ` · ${t.score}` : ""}</span>
                </div>
                <p className="text-xs text-slate-500">{t.person}{t.awaitingDecision ? " · closure pending" : ""}</p>
                {t.reason ? <p className="mt-0.5 text-xs text-slate-600">{t.reason}</p> : null}
              </li>
            ))}
            {data.verification.flagged.length === 0 ? <li className="py-4 text-center text-sm text-slate-500">Koi flagged task nahi.</li> : null}
          </ul>
        </Panel>

        <Panel action={<Link className="text-xs font-semibold text-indigo-700 hover:underline" href="/dashboard/payments">Payments →</Link>} subtitle={`${short(pendingTotal)} total`} title="Paisa lena baaki">
          <ul className="divide-y divide-slate-100 text-sm">
            {pending.map((r) => (
              <li className="flex items-center justify-between py-2" key={r.key}>
                <span><span className="font-medium text-slate-800">{r.client}</span><span className={`ml-2 text-xs ${r.overdue ? "font-semibold text-rose-700" : "text-slate-400"}`}>{r.overdue ? "overdue" : "due"} {r.date.slice(5)}</span></span>
                <span className="font-semibold text-slate-900">{r.estimate ? "≈ " : ""}{inr(r.amountInr)}</span>
              </li>
            ))}
            {s.oneTimePending ? <li className="flex items-center justify-between py-2"><span className="font-medium text-slate-800">One-time projects</span><span className="font-semibold text-slate-900">{inr(s.oneTimePending)}</span></li> : null}
          </ul>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Top clients · last 3 months</p>
          <ul className="mt-2 space-y-2">
            {topClients.map(([client, v]) => (
              <li className="text-sm" key={client}>
                <div className="flex justify-between"><span className="text-slate-700">{client}</span><span className="font-medium text-slate-900">{short(v)}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${(v / topMax) * 100}%`, background: SERIES[0] }} /></div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel action={<Link className="text-xs font-semibold text-indigo-700 hover:underline" href="/dashboard/projects">Projects →</Link>} subtitle={`${data.projects.counts.IN_PROGRESS ?? 0} chal rahe · ${data.projects.late.length} late`} title="Projects & clients">
          <div className="grid grid-cols-2 gap-2">
            {([["In progress", data.projects.counts.IN_PROGRESS], ["Planning", data.projects.counts.PLANNING], ["On hold", data.projects.counts.ON_HOLD], ["Completed", data.projects.counts.COMPLETED]] as const).map(([label, v]) => (
              <div className="rounded-lg bg-slate-50 px-3 py-2" key={label}><p className="text-[11px] text-slate-500">{label}</p><p className="text-lg font-semibold text-slate-900">{v ?? 0}</p></div>
            ))}
          </div>
          {data.projects.late.length ? (
            <>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Due date nikal gayi</p>
              <ul className="mt-2 space-y-1 text-sm">{data.projects.late.slice(0, 5).map((p) => <li className="text-rose-700" key={p.id}>• {p.name}</li>)}</ul>
            </>
          ) : null}
          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Clients</p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            {([["Active", (data.clients.ACTIVE ?? 0) + (data.clients.RECENT ?? 0), "bg-emerald-50 text-emerald-800"], ["Prospects", data.clients.PROSPECT ?? 0, "bg-indigo-50 text-indigo-800"], ["Completed", data.clients.COMPLETED ?? 0, "bg-slate-100 text-slate-700"], ["Inactive", data.clients.INACTIVE ?? 0, "bg-slate-100 text-slate-700"]] as const).map(([l, v, c]) => (
              <span className={`rounded-full px-3 py-1 font-medium ${c}`} key={l}>{l} {v}</span>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function HeroStat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      <p className="text-xs text-slate-400">{sub}</p>
    </div>
  );
}

function Kpi({ label, value, sub, tone, href, extra }: { label: string; value: string; sub: string; tone?: "good" | "bad"; href: string; extra?: string }) {
  return (
    <Link className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md" href={href}>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1.5 text-xl font-semibold tracking-tight ${tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-rose-700" : "text-slate-950"}`}>{value}{extra ? <span className="ml-2 align-middle text-xs font-semibold text-rose-700">{extra}</span> : null}</p>
      <p className="mt-1 text-xs text-slate-500">{sub}</p>
    </Link>
  );
}

function Panel({ title, subtitle, action, className = "", children }: { title: string; subtitle?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div><h2 className="font-semibold text-slate-900">{title}</h2>{subtitle ? <p className="text-xs text-slate-500">{subtitle}</p> : null}</div>
        {action ? <div className="shrink-0 whitespace-nowrap">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}
