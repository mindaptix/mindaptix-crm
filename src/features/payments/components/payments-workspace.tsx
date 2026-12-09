"use client";

import { useState } from "react";
import { ClientPaymentsPanel } from "@/features/payments/components/client-payments-panel";
import { FinancePanel } from "@/features/finance/components/finance-panel";
import { CeoDashboard } from "@/features/payments/components/ceo-dashboard";
import { PaymentLedger } from "@/features/payments/components/payment-ledger";
import type { PaymentsPageData } from "@/features/payments/types";

type FinanceProps = Parameters<typeof FinancePanel>[0];

/** Payments tab (Super Admin only): client payment records plus Profit & Loss and Skydo in one place. */
export function PaymentsWorkspace({ payments, finance, initialView, activeClients }: { payments: PaymentsPageData; finance: FinanceProps; initialView: "dashboard" | "payments" | "pnl"; activeClients: number }) {
  const [view, setView] = useState(initialView);
  const tabs = [
    { key: "dashboard" as const, label: "CEO dashboard" },
    { key: "pnl" as const, label: "Profit & Loss + Skydo" },
    { key: "payments" as const, label: "Client payments" },
  ];
  return (
    <div>
      <div className="flex gap-2 px-3 pt-3 sm:px-7 sm:pt-6">
        {tabs.map((t) => (
          <button className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${view === t.key ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700"}`} key={t.key} onClick={() => setView(t.key)} type="button">{t.label}</button>
        ))}
      </div>
      {view === "dashboard" ? <CeoDashboard activeClients={activeClients} entries={finance.entries} payments={payments.payments} projects={finance.projects} skydo={finance.skydoInvoices} /> : view === "pnl" ? <FinancePanel {...finance} /> : (
        <>
          <PaymentLedger payments={payments.payments} projects={finance.projects} skydo={finance.skydoInvoices} />
          <ClientPaymentsPanel data={payments} />
        </>
      )}
    </div>
  );
}
