import type { SkydoInvoiceView } from "@/features/finance/page-data";
import type { ClientPaymentEntry } from "@/features/payments/types";

/**
 * Everything is shown in INR. Received = what reached the bank after Skydo fee + GST.
 * Pending foreign invoices are estimated in INR from the same currency's past settlements
 * (INR received per unit), since the real figure is only known once Skydo converts it.
 */
export function inrRates(invoices: Array<Pick<SkydoInvoiceView, "currency" | "inrReceived" | "outstanding" | "amount">>) {
  const totals = new Map<string, { inr: number; amt: number }>();
  for (const i of invoices) {
    if (i.currency === "INR" || i.inrReceived <= 0 || i.outstanding > 0) continue;
    const t = totals.get(i.currency) ?? { inr: 0, amt: 0 };
    t.inr += i.inrReceived; t.amt += i.amount;
    totals.set(i.currency, t);
  }
  return (currency: string) => currency === "INR" ? 1 : (() => { const t = totals.get(currency); return t && t.amt ? t.inr / t.amt : 0; })();
}

export type PaymentRow = {
  key: string;
  /** What a "mark paid" action needs: the Skydo invoice number, or the manual payment record id. */
  id: string;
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
      const base = { id: i.invoiceNo, client: i.clientName, project: projectName(i.projectId), ref: i.invoiceNo, source: "Skydo" as const };
      const got = i.inrReceived > 0 ? i.inrReceived : i.currency === "INR" ? i.amount - i.outstanding : 0;
      if (got > 0) out.push({ ...base, key: `s-${i.invoiceNo}`, date: i.paidDate || i.invoiceDate || i.dueDate, kind: "RECEIVED", amountInr: got, estimate: false, overdue: false });
      if (i.outstanding > 0) out.push({ ...base, key: `sp-${i.invoiceNo}`, date: i.dueDate || i.invoiceDate, kind: "PENDING", amountInr: i.outstanding * rate(i.currency), estimate: i.currency !== "INR", overdue: Boolean(i.dueDate && i.dueDate < today) });
    }
    for (const p of payments) {
      const base = { id: p.id, client: p.clientName, project: p.projectName || projectName(p.projectId), ref: p.invoiceNumber || "—", source: "Manual" as const };
      if (p.transactions.length) {
        for (const t of p.transactions) out.push({ ...base, key: `t-${t.id}`, date: t.txDate.slice(0, 10), kind: "RECEIVED", amountInr: t.txAmount, estimate: false, overdue: false });
      } else if (p.receivedAmount > 0) {
        out.push({ ...base, key: `m-${p.id}`, date: (p.receivedDate || p.createdAt).slice(0, 10), kind: "RECEIVED", amountInr: p.receivedAmount, estimate: false, overdue: false });
      }
      if (p.balanceDue > 0) out.push({ ...base, key: `mp-${p.id}`, date: p.dueDate.slice(0, 10), kind: "PENDING", amountInr: p.balanceDue, estimate: false, overdue: Boolean(p.dueDate && p.dueDate.slice(0, 10) < today) });
    }
    return out.filter((r) => r.date).sort((a, b) => b.date.localeCompare(a.date));
}

