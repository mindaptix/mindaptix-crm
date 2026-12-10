import { createHash, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import connectDb from "@/database/mongodb/connect";
import { UserModel, type UserRecord } from "@/database/mongodb/models/user";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";

/**
 * Service API token for automation (e.g. Claude assigning tasks).
 *
 * Env (set on the server only):
 *   CRM_API_TOKEN_SHA256  sha256 hex of the token (comma-separate several). The raw token is never stored on the server.
 *   CRM_API_USER_EMAIL    the CRM user the token acts as (a MANAGER or SUPER_ADMIN account).
 *
 * Clients send:  Authorization: Bearer <token>
 * Only routes that call requireSession({ allowApiToken: true }) accept it.
 */
export async function getApiTokenSession(): Promise<AuthenticatedSession | null> {
  // Comma-separated list so several automations can each have their own token.
  const expectedHexes = (process.env.CRM_API_TOKEN_SHA256 ?? "").split(",").map((value) => value.trim().toLowerCase()).filter((value) => /^[a-f0-9]{64}$/.test(value));
  const email = (process.env.CRM_API_USER_EMAIL ?? "").trim().toLowerCase();
  if (!expectedHexes.length || !email) return null;

  const auth = (await headers()).get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(auth);
  if (!match) return null;

  const given = createHash("sha256").update(match[1]).digest();
  const matches = expectedHexes.some((hex) => { const expected = Buffer.from(hex, "hex"); return given.length === expected.length && timingSafeEqual(given, expected); });
  if (!matches) return null;

  await connectDb();
  const user = await UserModel.findOne(
    { email },
    { fullName: 1, email: 1, role: 1, managerId: 1, projectIds: 1, leadIds: 1, profilePhotoUrl: 1, status: 1 },
  ).lean<UserRecord | null>();
  if (!user || (user.status ?? "ACTIVE") !== "ACTIVE") return null;

  return {
    sessionId: "api-token",
    user: {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      managerId: user.managerId ?? "",
      projectIds: user.projectIds ?? [],
      leadIds: user.leadIds ?? [],
      profilePhotoUrl: user.profilePhotoUrl ?? "",
    },
  };
}
