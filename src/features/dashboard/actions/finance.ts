"use server";

import { revalidatePath } from "next/cache";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { FINANCE_CATEGORIES, FinanceEntryModel, type FinanceCategory } from "@/database/mongodb/models/finance/finance-entry";
import { parseCsv } from "@/features/clients/csv";
import { SkydoInvoiceModel } from "@/database/mongodb/models/finance/skydo-invoice";
import { parseSkydoCsv, skydoImportUpdate } from "@/features/finance/skydo-csv";
import { ProjectModel } from "@/database/mongodb/models/project";
import { isValidObjectId } from "mongoose";

type FinanceState = { error?: string; success?: string };

const REVENUE_CATEGORIES: FinanceCategory[] = ["RECURRING", "TEMPORARY", "ONE_TIME", "PROSPECT"];

async function requireSuperAdmin() {
  const session = await getCurrentSession();
  return session && session.user.role === "SUPER_ADMIN" ? session : null;
}

function num(formData: FormData, key: string) {
  const n = Number(String(formData.get(key) ?? "").replace(/,/g, "").trim() || 0);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export async function saveFinanceEntry(_previous: FinanceState, formData: FormData): Promise<FinanceState> {
  const session = await requireSuperAdmin();
  if (!session) return { error: "Only the Super Admin can manage finance." };

  const id = String(formData.get("entryId") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim() as FinanceCategory;
  const currency: "INR" | "USD_HOURLY" = String(formData.get("currency") ?? "INR") === "USD_HOURLY" ? "USD_HOURLY" : "INR";
  const fields = {
    amountInr: num(formData, "amountInr"),
    hourlyUsd: num(formData, "hourlyUsd"),
    hoursPerDay: num(formData, "hoursPerDay"),
    daysPerMonth: num(formData, "daysPerMonth"),
    platformFeePercent: num(formData, "platformFeePercent"),
    usdInrRate: num(formData, "usdInrRate"),
    receivedInr: num(formData, "receivedInr"),
  };
  if (name.length < 2) return { error: "Name is required." };
  if (!FINANCE_CATEGORIES.includes(category)) return { error: "Select a valid category." };
  if (Object.values(fields).some((v) => Number.isNaN(v))) return { error: "Amounts must be positive numbers." };
  if (fields.platformFeePercent > 100) return { error: "Fee % cannot be above 100." };
  if (currency === "USD_HOURLY" && fields.usdInrRate <= 0) return { error: "Enter the USD→INR rate." };

  const doc = {
    kind: (REVENUE_CATEGORIES.includes(category) ? "REVENUE" : "EXPENSE") as "REVENUE" | "EXPENSE",
    category,
    name,
    currency,
    ...fields,
    active: formData.getAll("active").includes("on"),
    notes: String(formData.get("notes") ?? "").trim().slice(0, 600),
    projectId: String(formData.get("projectId") ?? "").trim(),
  };

  await connectDb();
  if (doc.projectId && !isValidObjectId(doc.projectId)) return { error: "Select a valid project." };
  if (doc.projectId && !await ProjectModel.exists({ _id: doc.projectId })) return { error: "Select a valid project." };
  if (id) {
    const updated = await FinanceEntryModel.findByIdAndUpdate(id, { $set: doc }, { runValidators: true });
    if (!updated) return { error: "Entry not found." };
  } else {
    await FinanceEntryModel.create({ ...doc, createdByUserId: session.user.id });
  }
  revalidatePath("/dashboard/payments");
  return { success: id ? "Entry updated." : "Entry added." };
}

export async function deleteFinanceEntry(_previous: FinanceState, formData: FormData): Promise<FinanceState> {
  if (!await requireSuperAdmin()) return { error: "Only the Super Admin can manage finance." };
  await connectDb();
  const result = await FinanceEntryModel.findByIdAndDelete(String(formData.get("entryId") ?? "").trim());
  if (!result) return { error: "Entry not found." };
  revalidatePath("/dashboard/payments");
  return { success: "Entry deleted." };
}

/**
 * Imports entries from a CSV with headers:
 * name,category,amount_inr,received_inr,hourly_usd,hours_per_day,days_per_month,fee_percent,usd_inr_rate,notes
 * Rows whose name + category already exist are updated, others are added.
 */
export async function importFinanceCsv(_previous: FinanceState, formData: FormData): Promise<FinanceState> {
  const session = await requireSuperAdmin();
  if (!session) return { error: "Only the Super Admin can manage finance." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file." };
  if (file.size > 200 * 1024) return { error: "CSV is too large." };

  const [header, ...rows] = parseCsv(await file.text());
  const col = (n: string) => (header ?? []).findIndex((h) => h.trim().toLowerCase() === n);
  const c = { name: col("name"), category: col("category"), amount: col("amount_inr"), received: col("received_inr"), usd: col("hourly_usd"), hours: col("hours_per_day"), days: col("days_per_month"), fee: col("fee_percent"), rate: col("usd_inr_rate"), notes: col("notes") };
  if (c.name < 0 || c.category < 0) return { error: "CSV needs at least 'name' and 'category' columns." };
  const val = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const n = (r: string[], i: number) => { const x = Number(val(r, i).replace(/,/g, "") || 0); return Number.isFinite(x) && x >= 0 ? x : 0; };

  await connectDb();
  let count = 0;
  for (const r of rows) {
    const name = val(r, c.name);
    const category = val(r, c.category).toUpperCase() as FinanceCategory;
    if (name.length < 2 || !FINANCE_CATEGORIES.includes(category)) continue;
    const hourlyUsd = n(r, c.usd);
    const doc = {
      kind: (REVENUE_CATEGORIES.includes(category) ? "REVENUE" : "EXPENSE") as "REVENUE" | "EXPENSE",
      category,
      name,
      currency: (hourlyUsd > 0 ? "USD_HOURLY" : "INR") as "INR" | "USD_HOURLY",
      amountInr: n(r, c.amount),
      receivedInr: n(r, c.received),
      hourlyUsd,
      hoursPerDay: n(r, c.hours),
      daysPerMonth: n(r, c.days),
      platformFeePercent: Math.min(100, n(r, c.fee)),
      usdInrRate: n(r, c.rate),
      notes: val(r, c.notes).slice(0, 600),
      active: true,
    };
    await FinanceEntryModel.updateOne({ name, category }, { $set: doc, $setOnInsert: { createdByUserId: session.user.id } }, { upsert: true, runValidators: true });
    count++;
  }
  if (!count) return { error: "No valid rows found in the CSV." };
  revalidatePath("/dashboard/payments");
  return { success: `Imported ${count} entries.` };
}

/** Imports the Skydo invoices export (Skydo > Invoices > Download). Matched by invoice number, so re-importing updates. */
export async function importSkydoCsv(_previous: FinanceState, formData: FormData): Promise<FinanceState> {
  if (!await requireSuperAdmin()) return { error: "Only the Super Admin can manage finance." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the Skydo CSV file." };
  if (file.size > 900 * 1024) return { error: "CSV is too large." };
  let parsed;
  try {
    parsed = parseSkydoCsv(await file.text());
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not read the CSV." };
  }
  if (!parsed.length) return { error: "No invoices found in the CSV." };
  await connectDb();
  const manual = await SkydoInvoiceModel.find({ markedPaidManually: true }, { invoiceNo: 1 }).lean();
  const manualNos = new Set(manual.map((d) => d.invoiceNo));
  await SkydoInvoiceModel.bulkWrite(parsed.map((inv) => ({ updateOne: { filter: { invoiceNo: inv.invoiceNo }, update: { $set: skydoImportUpdate(inv, manualNos.has(inv.invoiceNo)) }, upsert: true } })));
  // New invoices of a client that is already linked to a project inherit that project.
  const linked = await SkydoInvoiceModel.aggregate<{ _id: string; projectId: string }>([
    { $match: { projectId: { $ne: "" } } },
    { $group: { _id: "$clientName", projectId: { $first: "$projectId" } } },
  ]);
  for (const l of linked) await SkydoInvoiceModel.updateMany({ clientName: l._id, projectId: "" }, { $set: { projectId: l.projectId } });
  revalidatePath("/dashboard/payments");
  return { success: `Imported ${parsed.length} Skydo invoices.` };
}

/** Marks one pending Skydo invoice as fully paid without waiting for the next Skydo export. */
export async function markSkydoInvoicePaid(_previous: FinanceState, formData: FormData): Promise<FinanceState> {
  if (!await requireSuperAdmin()) return { error: "Only the Super Admin can mark payments as paid." };
  const invoiceNo = String(formData.get("invoiceNo") ?? "").trim();
  const receivedNow = num(formData, "receivedInr");
  const paidDate = String(formData.get("paidDate") ?? "").trim() || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (!invoiceNo) return { error: "Invoice number is required." };
  if (!(receivedNow > 0)) return { error: "Enter the amount received in ₹." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidDate)) return { error: "Enter a valid paid date." };

  await connectDb();
  const invoice = await SkydoInvoiceModel.findOne({ invoiceNo }).lean();
  if (!invoice) return { error: "Invoice not found." };
  const outstanding = invoice.outstanding ?? 0;
  if (outstanding <= 0) return { error: "This invoice is already paid." };
  const earlier = (invoice.inrReceived ?? 0) > 0 ? invoice.inrReceived : invoice.currency === "INR" ? (invoice.amount ?? 0) - outstanding : 0;
  // Matching on outstanding stops a double click from adding the amount twice.
  const updated = await SkydoInvoiceModel.updateOne(
    { invoiceNo, outstanding },
    { $set: { status: "Paid", outstanding: 0, paidDate, inrReceived: earlier + receivedNow, markedPaidManually: true } },
  );
  if (!updated.matchedCount) return { error: "This invoice was just updated. Refresh and check again." };
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard");
  return { success: `${invoice.clientName || invoiceNo} marked as paid.` };
}

/** Links every Skydo invoice of one client (and its future imports) to a CRM project. Empty projectId unlinks. */
export async function linkSkydoClientToProject(_previous: FinanceState, formData: FormData): Promise<FinanceState> {
  if (!await requireSuperAdmin()) return { error: "Only the Super Admin can manage finance." };
  const clientName = String(formData.get("clientName") ?? "").trim();
  const projectId = String(formData.get("projectId") ?? "").trim();
  if (!clientName) return { error: "Client missing." };
  await connectDb();
  if (projectId && (!isValidObjectId(projectId) || !await ProjectModel.exists({ _id: projectId }))) return { error: "Select a valid project." };
  await SkydoInvoiceModel.updateMany({ clientName }, { $set: { projectId } });
  revalidatePath("/dashboard/payments");
  return { success: projectId ? "Project linked." : "Project unlinked." };
}
