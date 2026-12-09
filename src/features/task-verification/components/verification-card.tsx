"use client";

import { useState, useTransition } from "react";
import type { TaskVerificationView } from "@/features/dashboard/types";
import { rerunTaskVerification } from "@/features/task-verification/actions";

export const VERIFICATION_STYLE: Record<TaskVerificationView["status"], { label: string; className: string }> = {
  PENDING: { label: "Kryvo: checking…", className: "border-slate-200 bg-slate-50 text-slate-600" },
  RUNNING: { label: "Kryvo: checking…", className: "border-slate-200 bg-slate-50 text-slate-600" },
  VERIFIED: { label: "Kryvo: Verified", className: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  NEEDS_REVIEW: { label: "Kryvo: Needs review", className: "border-amber-200 bg-amber-50 text-amber-800" },
  SUSPICIOUS: { label: "Kryvo: Suspicious", className: "border-rose-200 bg-rose-50 text-rose-800" },
  ERROR: { label: "Kryvo: check failed", className: "border-slate-300 bg-slate-100 text-slate-700" },
};

export function VerificationBadge({ verification }: { verification: TaskVerificationView }) {
  const style = VERIFICATION_STYLE[verification.status] ?? VERIFICATION_STYLE.PENDING;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.7rem] font-semibold ${style.className}`}>
      {style.label}{verification.score !== null && verification.status !== "PENDING" && verification.status !== "RUNNING" ? ` · ${verification.score}/100` : ""}
    </span>
  );
}

/** Leadership view of Kryvo's result on a task waiting for closure. */
export function TaskVerificationCard({ verification, taskId, canRerun, onUpdated }: { verification: TaskVerificationView; taskId: string; canRerun: boolean; onUpdated: () => void }) {
  const [open, setOpen] = useState(verification.status === "SUSPICIOUS");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const style = VERIFICATION_STYLE[verification.status] ?? VERIFICATION_STYLE.PENDING;
  const busy = verification.status === "PENDING" || verification.status === "RUNNING";

  return (
    <div className={`mt-3 rounded-xl border px-4 py-3 text-xs ${style.className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button className="flex items-center gap-2 text-left font-semibold" onClick={() => setOpen((value) => !value)} type="button">
          <VerificationBadge verification={verification} />
          {!busy ? <span className="font-normal opacity-80">{verification.aiAvailable ? "AI + CRM rules" : "CRM rules only (Kryvo unavailable)"}</span> : null}
          {!busy ? <span className="font-normal underline">{open ? "Hide" : "Details"}</span> : null}
        </button>
        {canRerun ? (
          <button
            className="rounded-md border border-current px-2 py-1 font-semibold disabled:opacity-50"
            disabled={pending || busy}
            onClick={() => startTransition(async () => {
              const fd = new FormData();
              fd.set("taskId", taskId);
              const result = await rerunTaskVerification(fd);
              setError(result.error ?? "");
              onUpdated();
            })}
            type="button"
          >
            {pending ? "Checking…" : "Re-check"}
          </button>
        ) : null}
      </div>
      {error ? <p className="mt-2 text-rose-700">{error}</p> : null}
      {open && !busy ? (
        <div className="mt-3 space-y-2 text-slate-700">
          {verification.summary ? <p className="leading-5">{verification.summary}</p> : null}
          {verification.flags.length ? (
            <div><p className="font-semibold text-slate-800">Red flags</p><ul className="mt-1 list-disc space-y-0.5 pl-4">{verification.flags.map((flag) => <li key={flag.code}>{flag.message}</li>)}</ul></div>
          ) : null}
          {verification.findings.length ? (
            <div><p className="font-semibold text-slate-800">Findings</p><ul className="mt-1 list-disc space-y-0.5 pl-4">{verification.findings.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
          ) : null}
          {verification.commits.length ? (
            <div><p className="font-semibold text-slate-800">Commits checked</p><ul className="mt-1 space-y-0.5">{verification.commits.slice(0, 8).map((commit) => (
              <li key={commit.sha}><a className="font-mono text-indigo-700 hover:underline" href={commit.url} rel="noreferrer" target="_blank">{commit.sha.slice(0, 7)}</a> <span className="text-slate-500">{commit.repository}</span> {commit.message}</li>
            ))}</ul></div>
          ) : verification.repositories.length ? <p>Repositories checked: {verification.repositories.join(", ")}</p> : null}
          {verification.urlsChecked.length ? (
            <div><p className="font-semibold text-slate-800">Links opened</p><ul className="mt-1 space-y-0.5">{verification.urlsChecked.map((item) => (
              <li key={item.url}><span className={item.ok ? "text-emerald-700" : "text-rose-700"}>{item.ok ? "✓" : "✗"} {item.status || ""}</span> <a className="text-indigo-700 hover:underline" href={item.url} rel="noreferrer" target="_blank">{item.url}</a> {item.title ? <span className="text-slate-500">({item.title})</span> : null}</li>
            ))}</ul></div>
          ) : null}
          {verification.error && verification.status === "ERROR" ? <p className="text-rose-700">{verification.error}</p> : null}
          {verification.checkedAt ? <p className="text-[0.68rem] text-slate-500">Checked {new Date(verification.checkedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}. Advisory only: confirm before accepting or rejecting.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
