import { jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import { submitRegularizationRequest } from "@/features/dashboard/actions/regularization";
import { getRegularizationPageData } from "@/features/dashboard/server/page-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireSession();
  if (session.user.role !== "EMPLOYEE") {
    return jsonError(403, { error: "Only employees can view personal attendance corrections." });
  }
  const data = await getRegularizationPageData(session);
  return jsonOk({ requests: data.myRequests });
}

export async function POST(request: Request) {
  await requireSession();
  let body: {
    dateKey?: string;
    requestedCheckIn?: string;
    requestedCheckOut?: string;
    workMode?: string;
    reason?: string;
  };
  try {
    body = await request.json();
  } catch {
    return jsonError(400, { error: "Invalid JSON body." });
  }

  const form = new FormData();
  form.set("dateKey", String(body.dateKey ?? ""));
  form.set("requestedCheckIn", String(body.requestedCheckIn ?? ""));
  form.set("requestedCheckOut", String(body.requestedCheckOut ?? ""));
  form.set("workMode", String(body.workMode ?? "OFFICE"));
  form.set("reason", String(body.reason ?? ""));

  const result = await submitRegularizationRequest({}, form);
  if (result.error) return jsonError(400, { error: result.error });
  return jsonOk({ success: result.success ?? "Attendance correction requested." }, { status: 201 });
}
