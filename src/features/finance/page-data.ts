import "server-only";
import connectDb from "@/database/mongodb/connect";
import { FinanceEntryModel } from "@/database/mongodb/models/finance/finance-entry";
import { SkydoInvoiceModel } from "@/database/mongodb/models/finance/skydo-invoice";
import { ClientAccountModel } from "@/database/mongodb/models/sales/client-account";
import type { FinanceEntryView } from "@/features/finance/calc";
import type { ClientAccountView } from "@/features/clients/types";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";

function assertSuperAdmin(session: AuthenticatedSession) {
  if (session.user.role !== "SUPER_ADMIN") throw Object.assign(new Error("Super Admin only."), { status: 403 });
}

export type SkydoInvoiceView = { invoiceNo: string; clientName: string; status: string; currency: string; amount: number; outstanding: number; invoiceDate: string; dueDate: string; paidDate: string; projectId: string; inrReceived: number };

export async function getFinancePageData(session: AuthenticatedSession): Promise<{ entries: FinanceEntryView[]; skydoInvoices: SkydoInvoiceView[] }> {
  assertSuperAdmin(session);
  await connectDb();
  const [docs, skydo] = await Promise.all([
    FinanceEntryModel.find({}).sort({ kind: -1, category: 1, name: 1 }).lean(),
    SkydoInvoiceModel.find({}).sort({ invoiceNo: -1 }).limit(1000).lean(),
  ]);
  return {
    skydoInvoices: skydo.map((d) => ({ invoiceNo: d.invoiceNo, clientName: d.clientName ?? "", status: d.status ?? "", currency: d.currency ?? "", amount: d.amount ?? 0, outstanding: d.outstanding ?? 0, invoiceDate: d.invoiceDate ?? "", dueDate: d.dueDate ?? "", paidDate: d.paidDate ?? "", projectId: d.projectId ?? "", inrReceived: d.inrReceived ?? 0 })),
    entries: docs.map((d) => ({
      id: d._id.toString(),
      kind: d.kind,
      category: d.category,
      name: d.name,
      currency: d.currency,
      amountInr: d.amountInr ?? 0,
      hourlyUsd: d.hourlyUsd ?? 0,
      hoursPerDay: d.hoursPerDay ?? 0,
      daysPerMonth: d.daysPerMonth ?? 0,
      platformFeePercent: d.platformFeePercent ?? 0,
      usdInrRate: d.usdInrRate ?? 0,
      receivedInr: d.receivedInr ?? 0,
      active: d.active !== false,
      notes: d.notes ?? "",
      projectId: d.projectId ?? "",
    })),
  };
}

export async function getClientAccountsData(session: AuthenticatedSession): Promise<ClientAccountView[]> {
  assertSuperAdmin(session);
  await connectDb();
  const docs = await ClientAccountModel.find({}).sort({ lastActivity: -1, companyName: 1 }).lean();
  return docs.map((d) => ({
    id: d._id.toString(),
    companyName: d.companyName,
    status: d.status,
    referral: d.referral ?? "",
    source: d.source ?? "",
    monthlyValueInr: d.monthlyValueInr ?? 0,
    lastActivity: d.lastActivity ?? "",
    notes: d.notes ?? "",
    engagements: (d.engagements ?? []).map((e) => ({ project: e.project ?? "", whatsappGroup: e.whatsappGroup ?? "", status: e.status ?? "ACTIVE", lastActivity: e.lastActivity ?? "" })),
    contacts: (d.contacts ?? []).map((c) => ({ name: c.name ?? "", whatsappName: c.whatsappName ?? "", phone: c.phone ?? "", email: c.email ?? "", role: c.role ?? "" })),
  }));
}
