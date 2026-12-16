import connectDb from "@/database/mongodb/connect";
import { ClientAccountModel } from "@/database/mongodb/models/sales/client-account";
import { jsonOk } from "@/app/api/v1/_lib/http";
import { adminError, requireAdmin } from "../_lib";

export const dynamic = "force-dynamic";

/** GET /api/v1/admin/clients?q=<company or engagement project name>&status=ACTIVE */
export async function GET(request: Request) {
  try {
    await requireAdmin();
    await connectDb();
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim();
    const status = (url.searchParams.get("status") ?? "").trim().toUpperCase();
    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    if (q) { const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); filter.$or = [{ companyName: rx }, { "engagements.project": rx }, { "contacts.name": rx }]; }
    const clients = await ClientAccountModel.find(filter).sort({ companyName: 1 }).lean();
    return jsonOk({
      clients: clients.map((client) => ({
        id: client._id.toString(), companyName: client.companyName, status: client.status, monthlyValueInr: client.monthlyValueInr ?? 0,
        lastActivity: client.lastActivity ?? "", engagements: client.engagements ?? [], contacts: (client.contacts ?? []).map((contact) => contact.name).filter(Boolean),
      })),
    });
  } catch (error) { return adminError(error); }
}
