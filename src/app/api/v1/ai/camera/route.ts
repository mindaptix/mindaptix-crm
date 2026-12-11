import { NextResponse } from "next/server";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import { validServiceToken } from "@/features/ai-attendance/service-auth";
import { getCameraPreview, setCameraPreview } from "@/features/ai-attendance/preview-store";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!["SUPER_ADMIN", "MANAGER"].includes(session.user.role)) return NextResponse.json({ error: "Access denied." }, { status: 403 });
  const latest = getCameraPreview();
  if (latest) return new Response(Buffer.from(latest), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
  const base = process.env.AI_CAMERA_SERVICE_URL;
  const token = process.env.AI_ATTENDANCE_INGEST_TOKEN;
  if (!base || !token) return NextResponse.json({ error: "Camera service is not configured." }, { status: 503 });
  try {
    // Static server-side configuration only; callers cannot select a target URL.
    const response = await fetch(new URL("/snapshot", base), { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000), cache: "no-store", redirect: "error" });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/jpeg")) throw new Error("No preview");
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > 5_000_000) throw new Error("Preview too large");
    return new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Camera preview is offline or unavailable." }, { status: 503 }); }
}

export async function POST(request: Request) {
  if (!await validServiceToken(request)) return NextResponse.json({ error: "Invalid service token." }, { status: 401 });
  if (request.headers.get("content-type")?.split(";")[0] !== "image/jpeg") return NextResponse.json({ error: "JPEG preview required." }, { status: 400 });
  if (!request.body) return NextResponse.json({ error: "Empty preview." }, { status: 400 });
  const reader = request.body.getReader(); const parts: Uint8Array[] = []; let length = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    length += value.byteLength;
    if (length > 1_000_000) { await reader.cancel(); return NextResponse.json({ error: "Preview exceeds 1 MB." }, { status: 413 }); }
    parts.push(value);
  }
  const image = Buffer.concat(parts);
  if (image.length < 4 || image[0] !== 0xff || image[1] !== 0xd8 || image[image.length-2] !== 0xff || image[image.length-1] !== 0xd9) return NextResponse.json({ error: "Invalid JPEG." }, { status: 400 });
  setCameraPreview(image);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
