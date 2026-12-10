import { isSameRequestOrigin } from "@/shared/lib/same-origin";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import { answerCrmQuestion, AssistantError } from "@/features/admin-assistant/server/crm-assistant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };


export async function POST(request: Request) {
  try {
    const session = await getCurrentSession();
    if (!session) throw new AssistantError("Please sign in again.", 401);
    if (session.user.role !== "SUPER_ADMIN") throw new AssistantError("Only super admins can use the CRM assistant.", 403);
    if (!isSameRequestOrigin(request)) throw new AssistantError("Cross-origin assistant requests are not allowed.", 403);
    const body = await request.json() as { question?: unknown; history?: unknown };
    if (typeof body.question !== "string") throw new AssistantError("Ask a question.");
    return Response.json(await answerCrmQuestion(session, body.question, body.history), { headers });
  } catch (error) {
    const message = error instanceof AssistantError ? error.message : "The CRM assistant could not answer right now. Try again.";
    const status = error instanceof AssistantError ? error.status : 502;
    return Response.json({ error: message }, { status, headers });
  }
}
