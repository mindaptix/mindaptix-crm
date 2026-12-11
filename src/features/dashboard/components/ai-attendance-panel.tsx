"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { AttendancePageData } from "@/features/dashboard/types";
import type { OccupancySnapshot } from "@/features/ai-attendance/server";
import { CameraPreview, DeskIntegration, OfficeQr } from "@/features/ai-attendance/components";
import { AiBreakReview } from "@/features/ai-attendance/review-panel";

const modules = ["Overview", "Live camera", "Desk occupancy", "Reports", "Settings"] as const;
type Module = typeof modules[number];
const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

export function AiAttendancePanel({ attendance, occupancy: initial, canConfigure }: { attendance: AttendancePageData; occupancy: OccupancySnapshot; canConfigure: boolean }) {
  const [tab, setTab] = useState<Module>("Overview");
  const [occupancy, setOccupancy] = useState(initial);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch("/api/v1/ai/occupancy", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Occupancy update unavailable. Refresh or sign in again.");
        setOccupancy(await response.json()); setError("");
      } catch (e) { if (!controller.signal.aborted) { setError(e instanceof Error ? e.message : "Update unavailable."); setOccupancy(current => ({ ...current, connected: false })); } }
    }
    const timer = setInterval(refresh, 15_000);
    return () => { clearInterval(timer); controller.abort(); };
  }, []);
  const rows = attendance.todayRecords;
  const marked = rows.filter(row => row.status !== "NOT_MARKED" && row.status !== "ON_LEAVE");
  const completed = marked.filter(row => row.status === "COMPLETED");
  const average = completed.length ? Math.round(completed.reduce((sum, row) => sum + row.workedMinutes, 0) / completed.length) : null;
  const live = occupancy.connected && !!occupancy.updatedAt && Date.now() - new Date(occupancy.updatedAt).getTime() <= 120_000;
  const percent = live && occupancy.totalDesks ? Math.round((occupancy.occupiedDesks ?? 0) / occupancy.totalDesks * 100) : null;
  const updated = occupancy.updatedAt ? new Date(occupancy.updatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "No data received";
  return <div className="space-y-6">
    <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-widest text-cyan-300">Mindaptix · Office intelligence</p><h1 className="mt-2 text-3xl font-bold">AI Attendance</h1><p className="mt-2 max-w-2xl text-sm text-slate-300">Attendance records and anonymous office occupancy in one place.</p></div><span className={`rounded-full px-4 py-2 text-xs font-semibold ${live ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/15 text-amber-200"}`}>{live ? "Occupancy service connected" : "Camera / AI not connected"}</span></div>
      <p className="mt-5 text-xs text-slate-400">Camera counts are anonymous. Employees confirm their desk through authenticated office QR check-in. AI detects desk absence and return to record breaks. Occupancy does not determine salary or productivity.</p>
    </header>
    <div role="tablist" aria-label="AI Attendance sections" className="flex flex-wrap gap-2">{modules.map(name => <button key={name} id={`ai-tab-${name.replaceAll(" ", "-")}`} role="tab" aria-controls="ai-attendance-content" aria-selected={tab === name} type="button" onClick={() => setTab(name)} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${tab === name ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{name}</button>)}</div>
    {error && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{error}</p>}
    <section id="ai-attendance-content" role="tabpanel" aria-labelledby={`ai-tab-${tab.replaceAll(" ", "-")}`} className="space-y-5">
      {tab === "Overview" && <>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[["Employees", rows.length], ["Attendance marked today", marked.length], ["Average completed duration", average === null ? "—" : `${Math.floor(average / 60)}h ${average % 60}m`], ["Current occupancy", live ? occupancy.personCount : "—"]].map(([label, value]) => <div className={card} key={label}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-3 text-3xl font-bold text-slate-900">{value}</p></div>)}</div>
        <div className={card}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold text-slate-900">Today’s employee attendance</h2><Link className="text-sm font-semibold text-indigo-600" href="/dashboard/attendance">Manage attendance →</Link></div><p className="mt-1 text-xs text-slate-500">Existing CRM records · IST · AI breaks are shown separately below.</p><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500">{["Employee", "Check-in", "Check-out", "Duration", "Status"].map(label => <th key={label} className="px-3 py-3">{label}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.id} className="border-b border-slate-100"><td className="px-3 py-4 font-semibold text-slate-800">{row.employeeName}</td><td className="px-3 py-4">{row.checkInAt}</td><td className="px-3 py-4">{row.checkOutAt}</td><td className="px-3 py-4">{row.status === "COMPLETED" ? `${Math.floor(row.workedMinutes / 60)}h ${row.workedMinutes % 60}m` : "—"}</td><td className="px-3 py-4">{row.status.replaceAll("_", " ")}</td></tr>)}</tbody></table>{!rows.length && <p className="py-8 text-center text-slate-500">No employee attendance records available.</p>}</div></div>
      </>}
      {tab === "Live camera" && <CameraPreview />}
      {tab === "Desk occupancy" && <div className={card}><h2 className="text-lg font-bold">Anonymous desk occupancy</h2><p className="mt-4 text-4xl font-bold text-indigo-600">{percent === null ? "—" : `${percent}%`}</p><p className="mt-2 text-sm text-slate-600">{live ? `${occupancy.occupiedDesks} of ${occupancy.totalDesks} desks occupied · ${occupancy.personCount} people detected` : "Waiting for fresh camera detections. Counts older than two minutes are treated as offline."}</p><p className="mt-4 text-xs text-slate-500">Last received: {updated}{occupancy.updatedAt ? " IST" : ""}</p><p className="mt-4 text-sm text-slate-500">Configure desk assignments in Settings. Automatic break estimates appear below.</p></div>}
      {tab === "Reports" && <div className={card}><h2 className="text-lg font-bold">Attendance reports</h2><p className="mt-2 text-sm text-slate-600">Use current CRM reports for employee attendance. Download today’s AI break report separately from regular attendance reports.</p><div className="mt-5 flex flex-wrap gap-3"><a className="rounded-xl border px-4 py-2 text-sm font-semibold" href="/api/v1/ai/reports?format=csv">Download AI break report</a><Link className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white" href="/dashboard/reports">Open CRM reports</Link><Link className="rounded-xl border px-4 py-2 text-sm font-semibold" href="/dashboard/employees">Employee management</Link></div></div>}
      {tab === "Overview" && <><DeskIntegration />{canConfigure && <AiBreakReview />}</>}
      {tab === "Desk occupancy" && <DeskIntegration />}
      {tab === "Settings" && <><OfficeQr />{canConfigure ? <DeskIntegration editable /> : <p className="text-sm text-slate-500">Ask the Super Admin to configure desk assignments.</p>}</>}
    </section>
  </div>;
}
