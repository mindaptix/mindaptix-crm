import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import { createOfficeQr } from "@/features/ai-attendance/qr";
import { getQrSigningSecret } from "@/features/ai-attendance/credentials";

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!["SUPER_ADMIN", "MANAGER"].includes(session.user.role)) return NextResponse.json({ error: "Access denied." }, { status: 403 });
  try {
    const token = createOfficeQr(Date.now(), await getQrSigningSecret());
    const url = new URL("/dashboard/attendance/verify", request.url); url.searchParams.set("token", token);
    const image = await QRCode.toDataURL(url.toString(), { width: 300, margin: 2 });
    return NextResponse.json({ image, expiresAt: new Date(Date.now()+90_000).toISOString() }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Configure AI_ATTENDANCE_QR_SECRET (at least 32 random characters)." }, { status: 503 }); }
}
