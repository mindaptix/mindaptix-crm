import type { ReactNode } from "react";

type DashboardTableColumn = {
  className?: string;
  label: string;
};

type DashboardTableProps = {
  columns: DashboardTableColumn[];
  emptyMessage: string;
  hasRows: boolean;
  hideScrollbar?: boolean;
  fixedLayout?: boolean;
  children: ReactNode;
};

export function DashboardTable({ children, columns, emptyMessage, hasRows, hideScrollbar = false, fixedLayout = false }: DashboardTableProps) {
  if (!hasRows) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-sm leading-6 text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className={`w-full max-w-full overflow-x-auto rounded-xl border border-[var(--line)] ${hideScrollbar ? "hide-scrollbar" : ""}`}>
      <table className={`min-w-full border-collapse bg-white text-sm text-slate-700 ${fixedLayout ? "table-fixed" : ""}`}>
        <thead className="bg-slate-50">
          <tr>
            {columns.map((column) => (
              <th
                className={`border-b border-[var(--line)] px-4 py-2.5 text-left text-xs font-medium text-slate-500 ${column.className ?? ""}`}
                key={column.label}
                scope="col"
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export function DashboardTableCell({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={`px-4 py-3 align-top ${className}`}>{children}</td>;
}
