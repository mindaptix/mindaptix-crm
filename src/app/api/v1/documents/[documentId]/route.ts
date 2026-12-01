import { jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import { deleteEmployeeDocument } from "@/features/dashboard/actions/documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ documentId: string }> },
) {
  const session = await requireSession();
  if (session.user.role !== "EMPLOYEE") {
    return jsonError(403, { error: "Only employees can delete personal documents in the mobile app." });
  }
  const { documentId } = await context.params;
  if (!documentId) return jsonError(400, { error: "Document ID is required." });

  const form = new FormData();
  form.set("documentId", documentId);
  const result = await deleteEmployeeDocument({}, form);
  if (result.error) {
    const status = result.error === "Document not found." ? 404 : 403;
    return jsonError(status, { error: result.error });
  }
  return jsonOk({ success: result.success ?? "Document deleted." });
}
