import { jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import { getNavigationForSession } from "@/app/api/v1/_lib/modules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/v1/navigation: the signed-in role's menu, same items and order as the web sidebar. */
export async function GET() {
  try {
    const session = await requireSession();
    return jsonOk(getNavigationForSession(session));
  } catch {
    return jsonError(401, { error: "Authentication required.", code: "UNAUTHORIZED" });
  }
}
