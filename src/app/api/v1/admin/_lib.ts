import { requireSession, jsonError, getErrorStatus } from "@/app/api/v1/_lib/http";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";

/**
 * Admin API: Super Admin only. Works with a signed-in session or the service token
 * (Authorization: Bearer <token>, see features/auth/lib/api-token.ts; CRM_API_USER_EMAIL must be a SUPER_ADMIN).
 */
export async function requireAdmin(): Promise<AuthenticatedSession> {
  const session = await requireSession({ allowApiToken: true });
  if (session.user.role !== "SUPER_ADMIN") throw Object.assign(new Error("Forbidden"), { status: 403 });
  return session;
}

export function adminError(error: unknown) {
  const status = getErrorStatus(error);
  return jsonError(status, { error: status === 401 ? "Unauthorized." : status === 403 ? "Super Admin only." : error instanceof Error && status < 500 ? error.message : "Request failed." });
}

export const istDateKey = (date: Date | string | null | undefined) => {
  if (!date) return "";
  const value = new Date(date);
  return Number.isFinite(value.getTime()) ? new Date(value.getTime() + 330 * 60_000).toISOString().slice(0, 10) : "";
};

export const todayIst = () => istDateKey(new Date());
