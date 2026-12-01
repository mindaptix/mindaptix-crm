import { jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import { getDashboardOverviewData } from "@/features/dashboard/server/page-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireSession();
  const dashboard = await getDashboardOverviewData(session);
  return jsonOk({ dashboard });
}
