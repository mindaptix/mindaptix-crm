import { revalidatePath } from "next/cache";
import connectDb from "@/database/mongodb/connect";
import { CLIENT_ACCOUNT_STATUSES, ClientAccountModel } from "@/database/mongodb/models/sales/client-account";
import { jsonOk, jsonError } from "@/app/api/v1/_lib/http";
import { adminError, requireAdmin } from "../../_lib";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/v1/admin/clients/:id
 * body: { status?: ACTIVE | RECENT | PROSPECT | COMPLETED | INACTIVE, monthlyValueInr?: number (>= 0), lastActivity?: YYYY-MM-DD }
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ clientId: string }> }) {
  try {
    await requireAdmin();
    const { clientId } = await params;
    const body = await request.json().catch(() => ({})) as { status?: string; monthlyValueInr?: unknown; lastActivity?: string };
    const update: Record<string, unknown> = {};
    if (body.status !== undefined) {
      const status = String(body.status).toUpperCase();
      if (!CLIENT_ACCOUNT_STATUSES.includes(status as (typeof CLIENT_ACCOUNT_STATUSES)[number])) return jsonError(400, { error: `status must be one of ${CLIENT_ACCOUNT_STATUSES.join(", ")}.` });
      update.status = status;
    }
    if (body.monthlyValueInr !== undefined) {
      const value = Number(String(body.monthlyValueInr).replace(/,/g, ""));
      if (!Number.isFinite(value) || value < 0) return jsonError(400, { error: "monthlyValueInr must be a number >= 0." });
      update.monthlyValueInr = value;
    }
    if (body.lastActivity !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.lastActivity))) return jsonError(400, { error: "lastActivity must be YYYY-MM-DD." });
      update.lastActivity = String(body.lastActivity);
    }
    if (!Object.keys(update).length) return jsonError(400, { error: "Nothing to update." });

    await connectDb();
    const client = await ClientAccountModel.findByIdAndUpdate(clientId, update, { new: true, runValidators: true }).lean();
    if (!client) return jsonError(404, { error: "Client not found." });
    revalidatePath("/dashboard/clients");
    revalidatePath("/dashboard/finance");
    return jsonOk({ id: clientId, companyName: client.companyName, status: client.status, monthlyValueInr: client.monthlyValueInr ?? 0, lastActivity: client.lastActivity ?? "" });
  } catch (error) { return adminError(error); }
}
