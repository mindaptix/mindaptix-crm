import { getErrorStatus, jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import { getEmployeeDetailData, getProjectDetailData } from "@/features/dashboard/server/page-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/v1/details/employee/{id} or /api/v1/details/project/{id}: leadership-only profile pages. */
export async function GET(_request: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  try {
    const session = await requireSession();
    if (session.user.role !== "SUPER_ADMIN" && session.user.role !== "MANAGER") {
      return jsonError(403, { error: "Only admins can open this page.", code: "FORBIDDEN" });
    }
    const { kind, id } = await params;
    if (!/^[a-f0-9]{24}$/i.test(id)) return jsonError(400, { error: "Invalid id." });
    if (kind === "employee") return jsonOk({ data: await getEmployeeDetailData(session, id) });
    if (kind === "project") return jsonOk({ data: await getProjectDetailData(session, id) });
    return jsonError(404, { error: "Unknown detail type." });
  } catch (error) {
    const status = getErrorStatus(error);
    if (status === 401) return jsonError(401, { error: "Authentication required.", code: "UNAUTHORIZED" });
    return jsonError(404, { error: "Not found." });
  }
}
