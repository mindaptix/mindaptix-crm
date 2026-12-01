import { jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import { uploadEmployeeDocument } from "@/features/dashboard/actions/documents";
import { getEmployeeDocumentsData } from "@/features/dashboard/server/page-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireSession();
  if (session.user.role !== "EMPLOYEE") {
    return jsonError(403, { error: "Only employees can access personal documents in the mobile app." });
  }
  const data = await getEmployeeDocumentsData(session);
  return jsonOk(data);
}

export async function POST(request: Request) {
  const session = await requireSession();
  if (session.user.role !== "EMPLOYEE") {
    return jsonError(403, { error: "Only employees can upload personal documents in the mobile app." });
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data")) {
    return jsonError(415, { error: "Documents must be uploaded as multipart/form-data." });
  }

  const form = await request.formData();
  // The mobile endpoint is deliberately self-service only. Managers must use
  // the dashboard when uploading a document for somebody else.
  form.delete("targetUserId");
  const result = await uploadEmployeeDocument({}, form);
  if (result.error) return jsonError(400, { error: result.error });
  return jsonOk({ success: result.success ?? "Document uploaded successfully." }, { status: 201 });
}
