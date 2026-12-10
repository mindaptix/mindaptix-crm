import type React from "react";
import Link from "next/link";

/** Board (default, card lanes) / Table switch shown above both task views. */
export function TaskViewTabs({ active }: { active: "list" | "board" }) {
  const tab = (key: "list" | "board", href: string, label: string, icon: React.ReactNode) => (
    <Link
      aria-current={active === key ? "page" : undefined}
      className={`relative flex items-center gap-1.5 px-1 pb-2.5 pt-1 text-sm font-medium transition ${active === key ? "text-blue-700 after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-blue-600" : "text-slate-500 hover:text-slate-900"}`}
      href={href}
    >
      {icon}
      {label}
    </Link>
  );
  return (
    <div className="border-b border-slate-200 px-3 pt-2 sm:px-7">
      <nav aria-label="Task views" className="flex items-center gap-5">
        {tab("board", "/dashboard/tasks/board", "Board", <svg fill="none" height="15" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="15"><rect height="16" rx="2" width="5" x="3" y="4" /><rect height="11" rx="2" width="5" x="10" y="4" /><rect height="7" rx="2" width="5" x="17" y="4" /></svg>)}
        {tab("list", "/dashboard/tasks", "Table", <svg fill="none" height="15" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="15"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>)}
      </nav>
    </div>
  );
}
