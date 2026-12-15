import { getErrorStatus, jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import { canReadModule, getModuleLoader } from "@/app/api/v1/_lib/modules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/modules/{module}
 * Role-aware read API for every CRM module. Returns the same data the web dashboard page renders
 * for the signed-in user's role (Super Admin, Admin/Manager, Employee, Sales).
 */
export async function GET(request: Request, { params }: { params: Promise<{ module: string }> }) {
  try {
    const session = await requireSession();
    const { module } = await params;
    const loader = getModuleLoader(module);
    if (!loader) return jsonError(404, { error: "Unknown module.", code: "UNKNOWN_MODULE" });
    if (!canReadModule(session.user.role, module)) return jsonError(403, { error: "You do not have access to this module.", code: "FORBIDDEN" });
    const data = await loader(session, new URL(request.url).searchParams);
    return jsonOk({ module, data });
  } catch (error) {
    const status = getErrorStatus(error);
    if (status === 401) return jsonError(401, { error: "Authentication required.", code: "UNAUTHORIZED" });
    console.error("v1 module read failed", error);
    return jsonError(status >= 500 ? 500 : status, { error: status < 500 && error instanceof Error ? error.message : "Could not load this module." });
  }
}
