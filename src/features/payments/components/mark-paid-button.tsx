"use client";

import { useActionState, useState } from "react";
import { markSkydoInvoicePaid } from "@/features/dashboard/actions/finance";
import { markPaymentReceived } from "../actions";

type Props = { source: "Skydo" | "Manual"; id: string; client: string; amountInr: number; estimate: boolean };

/** Marks one pending payment as fully paid. Skydo invoices also ask for the ₹ that actually reached the bank. */
export function MarkPaidButton({ source, id, client, amountInr, estimate }: Props) {
  const [open, setOpen] = useState(false);
  const [state, action, saving] = useActionState<{ error?: string; success?: string }, FormData>(source === "Skydo" ? markSkydoInvoicePaid : markPaymentReceived, {});
  const field = "mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-normal text-slate-900";

  if (!open) {
    return <button className="whitespace-nowrap rounded-md border border-emerald-700 bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800" onClick={() => setOpen(true)} type="button">Mark paid</button>;
  }
  return (
    <form action={action} className="w-56 space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-left">
      <p className="text-xs font-semibold text-emerald-900">{client}: poora payment aa gaya?</p>
      {source === "Skydo" ? (
        <>
          <input name="invoiceNo" type="hidden" value={id} />
          <label className="block text-xs font-medium text-slate-700">Bank mein kitne ₹ aaye{estimate ? " (andaaza bhara hai)" : ""}
            <input className={field} defaultValue={amountInr > 0 ? amountInr.toFixed(2) : ""} min="0.01" name="receivedInr" required step="0.01" type="number" />
          </label>
          <label className="block text-xs font-medium text-slate-700">Paid date
            <input className={field} defaultValue={new Date().toLocaleDateString("en-CA")} name="paidDate" required type="date" />
          </label>
        </>
      ) : <input name="paymentId" type="hidden" value={id} />}
      {state.error ? <p className="text-xs text-rose-600">{state.error}</p> : null}
      <div className="flex gap-2">
        <button className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50" disabled={saving} type="submit">{saving ? "Saving…" : "Confirm paid"}</button>
        <button className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700" onClick={() => setOpen(false)} type="button">Cancel</button>
      </div>
    </form>
  );
}
