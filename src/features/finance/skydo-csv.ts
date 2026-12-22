import { parseCsv } from "@/features/clients/csv";

export type ParsedSkydoInvoice = {
  invoiceNo: string;
  clientName: string;
  status: string;
  currency: string;
  amount: number;
  outstanding: number;
  invoiceDate: string;
  dueDate: string;
  paidDate: string;
  /** INR that reached the bank after Skydo fee + GST. Undefined when the CSV has no such column. */
  inrReceived?: number;
};

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/** "7 Dec 2026", "07/12/2026", "2026-12-07" → "2026-12-07" (day-first for slashes, as Skydo is India-based). */
export function normalizeDate(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*,?[\s-](\d{4})/.exec(s);
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}`;
  m = /^([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})/.exec(s);
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${MONTHS[m[1].toLowerCase()]}-${m[2].padStart(2, "0")}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return s.slice(0, 20);
}

/** "EUR 323.50", "323.50", "€1,234" → { currency, value } */
export function parseMoney(raw: string): { currency: string; value: number } {
  const s = raw.trim();
  const code = /\b([A-Z]{3})\b/.exec(s)?.[1] ?? (s.includes("€") ? "EUR" : s.includes("£") ? "GBP" : s.includes("₹") ? "INR" : s.includes("$") ? "USD" : "");
  const num = Number(s.replace(/[^0-9.\-]/g, ""));
  return { currency: code, value: Number.isFinite(num) ? num : 0 };
}

/** Parses Skydo's invoice export. Header names are matched loosely so small format changes still import. */
export function parseSkydoCsv(text: string): ParsedSkydoInvoice[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const h = header.map((x) => x.trim().toLowerCase());
  const find = (...needles: string[]) => h.findIndex((x) => needles.some((n) => x.includes(n)));
  const c = {
    no: find("invoice no", "invoice number", "invoice #", "invoice id"),
    client: find("client", "customer", "bill to"),
    status: find("status"),
    currency: h.findIndex((x) => x === "currency" || x === "invoice currency"),
    amount: find("invoice amount", "total amount", "amount"),
    outstanding: find("outstanding", "amount due", "balance"),
    invoiceDate: find("invoice date", "issue date", "created"),
    dueDate: find("due date"),
    paidDate: find("paid on", "payment date", "paid date", "settled on", "settlement date"),
    inr: find("inr received", "settled amount", "amount received (inr)", "inr amount", "you'll receive"),
  };
  if (c.no < 0) throw new Error("Skydo CSV mein 'Invoice No' column nahi mila.");
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");

  const out: ParsedSkydoInvoice[] = [];
  for (const r of rows) {
    const invoiceNo = get(r, c.no);
    if (!invoiceNo) continue;
    const amount = parseMoney(get(r, c.amount));
    const outstanding = parseMoney(get(r, c.outstanding));
    out.push({
      invoiceNo,
      clientName: get(r, c.client),
      status: get(r, c.status),
      currency: (get(r, c.currency) || amount.currency || outstanding.currency).toUpperCase().slice(0, 8),
      amount: amount.value,
      outstanding: c.outstanding >= 0 ? outstanding.value : /paid/i.test(get(r, c.status)) ? 0 : amount.value,
      invoiceDate: normalizeDate(get(r, c.invoiceDate)),
      dueDate: normalizeDate(get(r, c.dueDate)),
      paidDate: normalizeDate(get(r, c.paidDate)),
      ...(c.inr >= 0 ? { inrReceived: parseMoney(get(r, c.inr)).value } : {}),
    });
  }
  return out;
}

/**
 * What an import may write on an invoice. Dates and ₹ the export leaves blank keep the CRM's value.
 * An invoice the Super Admin marked paid is not reopened by an export that still shows it unpaid;
 * once Skydo shows it paid, Skydo's data wins.
 */
export function skydoImportUpdate(inv: ParsedSkydoInvoice, markedPaidManually: boolean): Partial<ParsedSkydoInvoice> & { markedPaidManually?: boolean } {
  const { status, outstanding, invoiceDate, dueDate, paidDate, inrReceived, ...base } = inv;
  const details = { ...base, ...(invoiceDate ? { invoiceDate } : {}), ...(dueDate ? { dueDate } : {}) };
  if (markedPaidManually && outstanding > 0) return details;
  return {
    ...details,
    status,
    outstanding,
    ...(paidDate ? { paidDate } : {}),
    ...(inrReceived ? { inrReceived } : {}),
    ...(markedPaidManually ? { markedPaidManually: false } : {}),
  };
}
