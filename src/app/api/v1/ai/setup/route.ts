import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { AiCredentials } from "@/features/ai-attendance/credentials";

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (session.user.role !== "SUPER_ADMIN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  if (typeof body?.serviceToken !== "string" || !/^[a-f0-9]{64}$/i.test(body.serviceToken)) return NextResponse.json({ error: "Provide a random 32-byte service token as 64 hexadecimal characters." }, { status: 400 });
  await connectDb();
  await AiCredentials.findOneAndUpdate({ key: "office" }, {
    $set: { serviceTokenHash: createHash("sha256").update(body.serviceToken).digest("hex"), updatedBy: session.user.id },
    $setOnInsert: { key: "office", qrSigningSecret: randomBytes(32).toString("hex") },
  }, { upsert: true });
  return NextResponse.json({ ok: true, configured: true }, { headers: { "Cache-Control": "private, no-store" } });
}
