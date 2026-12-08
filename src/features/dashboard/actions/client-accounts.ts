"use server";

import { revalidatePath } from "next/cache";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { CLIENT_ACCOUNT_STATUSES, ClientAccountModel, type ClientAccountStatus } from "@/database/mongodb/models/sales/client-account";
import { groupClientRows, normalizeStatus } from "@/features/clients/csv";

type ClientAccountState = { error?: string; success?: string };

const MAX_CSV_BYTES = 900 * 1024; // Server Actions accept ~1 MB bodies by default

async function isSuperAdmin() {
  const session = await getCurrentSession();
  return Boolean(session && session.user.role === "SUPER_ADMIN");
}

/** "Name | Phone | Email | Role" per line. */
function parseContacts(text: string) {
  return text.split(/\r?\n/).map((line) => line.split("|").map((p) => p.trim())).filter((p) => p.some(Boolean)).slice(0, 50)
    .map(([name = "", phone = "", email = "", role = ""]) => ({ name, whatsappName: "", phone, email: email.toLowerCase(), role }));
}

/** "Project | Status | Last activity (YYYY-MM-DD) | WhatsApp group" per line. */
function parseEngagements(text: string) {
  return text.split(/\r?\n/).map((line) => line.split("|").map((p) => p.trim())).filter((p) => p.some(Boolean)).slice(0, 30)
    .map(([project = "", status = "", lastActivity = "", whatsappGroup = ""]) => ({ project, status: normalizeStatus(status || "active"), lastActivity, whatsappGroup }));
}

export async function saveClientAccount(_previous: ClientAccountState, formData: FormData): Promise<ClientAccountState> {
  if (!await isSuperAdmin()) return { error: "Only the Super Admin can manage clients." };
  const id = String(formData.get("accountId") ?? "").trim();
  const companyName = String(formData.get("companyName") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim() as ClientAccountStatus;
  const monthlyValueInr = Number(String(formData.get("monthlyValueInr") ?? "0").replace(/,/g, "") || 0);
  const lastActivity = String(formData.get("lastActivity") ?? "").trim();
  if (companyName.length < 2) return { error: "Company name is required." };
  if (!CLIENT_ACCOUNT_STATUSES.includes(status)) return { error: "Select a valid status." };
  if (!Number.isFinite(monthlyValueInr) || monthlyValueInr < 0) return { error: "Monthly value must be a positive number." };
  if (lastActivity && !/^\d{4}-\d{2}-\d{2}$/.test(lastActivity)) return { error: "Last activity must be a date." };

  const doc = {
    companyName,
    status,
    monthlyValueInr,
    lastActivity,
    referral: String(formData.get("referral") ?? "").trim().slice(0, 120),
    source: String(formData.get("source") ?? "").trim().slice(0, 120),
    notes: String(formData.get("notes") ?? "").trim().slice(0, 4000),
    contacts: parseContacts(String(formData.get("contacts") ?? "")),
    engagements: parseEngagements(String(formData.get("engagements") ?? "")),
  };

  await connectDb();
  const clash = await ClientAccountModel.findOne({ companyName, ...(id ? { _id: { $ne: id } } : {}) }, { _id: 1 }).lean();
  if (clash) return { error: "A client with this name already exists." };
  if (id) {
    if (!await ClientAccountModel.findByIdAndUpdate(id, { $set: doc }, { runValidators: true })) return { error: "Client not found." };
  } else {
    await ClientAccountModel.create(doc);
  }
  revalidatePath("/dashboard/clients");
  return { success: id ? "Client updated." : "Client added." };
}

export async function deleteClientAccount(_previous: ClientAccountState, formData: FormData): Promise<ClientAccountState> {
  if (!await isSuperAdmin()) return { error: "Only the Super Admin can manage clients." };
  await connectDb();
  if (!await ClientAccountModel.findByIdAndDelete(String(formData.get("accountId") ?? "").trim())) return { error: "Client not found." };
  revalidatePath("/dashboard/clients");
  return { success: "Client deleted." };
}

/**
 * Imports the client sheet CSV. Re-importing is safe: clients are matched by name, CSV fields
 * (status, projects, contacts, source, last activity) are refreshed, and monthly value plus any
 * notes typed in the CRM are kept.
 */
export async function importClientAccountsCsv(_previous: ClientAccountState, formData: FormData): Promise<ClientAccountState> {
  if (!await isSuperAdmin()) return { error: "Only the Super Admin can manage clients." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file." };
  if (file.size > MAX_CSV_BYTES) return { error: "CSV is too large (max 900 KB)." };

  let parsed;
  try {
    parsed = groupClientRows(await file.text());
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not read the CSV." };
  }
  if (!parsed.length) return { error: "No client rows found in the CSV." };

  await connectDb();
  let created = 0;
  let updated = 0;
  for (const c of parsed) {
    const existing = await ClientAccountModel.findOne({ companyName: c.companyName }, { notes: 1 }).lean();
    const { notes, ...csvFields } = c;
    if (existing) {
      await ClientAccountModel.updateOne({ _id: existing._id }, { $set: { ...csvFields, ...(existing.notes ? {} : { notes }) } });
      updated++;
    } else {
      await ClientAccountModel.create(c);
      created++;
    }
  }
  revalidatePath("/dashboard/clients");
  return { success: `Imported ${parsed.length} clients (${created} new, ${updated} updated).` };
}
