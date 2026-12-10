import type React from "react";
import Link from "next/link";

/** List / Board switch shown above both task views. */
export function TaskViewTabs({ active }: { active: "list" | "board" }) {
  const tab = (key: "list" | "board", href: string, label: string, icon: React.ReactNode) => (
    <Link
      aria-current={active === key ? "page" : undefined}
      className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${active === key ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
      href={href}
    >
      {icon}
      {label}
    </Link>
  );
  return (
    <div className="px-3 pt-3 sm:px-7 sm:pt-6">
      <nav aria-label="Task views" className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
        {tab("list", "/dashboard/tasks", "List", <svg fill="none" height="14" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="14"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>)}
        {tab("board", "/dashboard/tasks/board", "Board", <svg fill="none" height="14" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="14"><rect height="16" rx="2" width="7" x="3" y="4" /><rect height="10" rx="2" width="7" x="14" y="4" /></svg>)}
      </nav>
    </div>
  );
}
