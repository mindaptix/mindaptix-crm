"use client";
import { useEffect, useState } from "react";

const LIMIT = 60 * 60;

// Shows once per day when the signed-in employee's AI-tracked breaks reach 1 hour.
export function BreakLimitPopup({ userId, dateKey }: { userId: string; dateKey: string }) {
  const [open, setOpen] = useState(false);
  const storageKey = `break-limit-seen:${userId}:${dateKey}`;
  useEffect(() => {
    if (typeof window === "undefined" || localStorage.getItem(storageKey)) return;
    let active = true;
    async function check() {
      try {
        const r = await fetch("/api/v1/ai/desks", { cache: "no-store" });
        if (!r.ok) return;
        const data = await r.json();
        const mine = (data.sessions ?? []).find((s: { userId: string }) => s.userId === userId);
        if (!mine) return;
        const st = mine.state ?? {};
        const total = (st.breakSeconds ?? 0) + (st.breakStartedAt ? Math.floor((Date.now() - st.breakStartedAt) / 1000) : 0);
        if (active && (mine.breakLimitNotifiedAt || total >= LIMIT)) setOpen(true);
      } catch { /* Try again on the next poll. */ }
    }
    void check();
    const timer = setInterval(check, 60_000);
    return () => { active = false; clearInterval(timer); };
  }, [storageKey, userId]);
  if (!open) return null;
  function close() { localStorage.setItem(storageKey, "1"); setOpen(false); }
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="break-limit-title" className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <h2 id="break-limit-title" className="text-lg font-semibold text-red-700">You have reached your daily break time</h2>
        <p className="mt-3 text-sm text-slate-700">You have used your full 1 hour break for today. If you leave your seat again and do not work, your salary will be deducted.</p>
        <button type="button" onClick={close} className="mt-5 w-full rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white">I understand</button>
      </div>
    </div>
  );
}
