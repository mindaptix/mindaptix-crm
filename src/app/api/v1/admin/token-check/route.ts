import { createHash, timingSafeEqual } from "node:crypto";
import connectDb from "@/database/mongodb/connect";
import { UserModel } from "@/database/mongodb/models/user";
import { jsonOk } from "@/app/api/v1/_lib/http";

export const dynamic = "force-dynamic";

/** GET /api/v1/admin/token-check: explains why a service token is rejected. Reveals no secret values. */
export async function GET(request: Request) {
  const hashes = (process.env.CRM_API_TOKEN_SHA256 ?? "").split(",").map((value) => value.trim().toLowerCase());
  const valid = hashes.filter((value) => /^[a-f0-9]{64}$/.test(value));
  const email = (process.env.CRM_API_USER_EMAIL ?? "").trim().toLowerCase();
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  const given = token ? createHash("sha256").update(token).digest() : null;
  const tokenMatched = Boolean(given && valid.some((hex) => { const expected = Buffer.from(hex, "hex"); return expected.length === given.length && timingSafeEqual(expected, given); }));
  let user: { role?: string; status?: string } | null = null;
  if (tokenMatched && email) { await connectDb(); user = await UserModel.findOne({ email }, { role: 1, status: 1 }).lean(); }
  return jsonOk({
    hashEntries: hashes.filter(Boolean).length,
    validHashEntries: valid.length,
    emailConfigured: Boolean(email),
    tokenSent: Boolean(token),
    tokenMatched,
    userFound: tokenMatched ? Boolean(user) : undefined,
    userRole: tokenMatched ? user?.role ?? null : undefined,
    userActive: tokenMatched && user ? (user.status ?? "ACTIVE") === "ACTIVE" : undefined,
  });
}
