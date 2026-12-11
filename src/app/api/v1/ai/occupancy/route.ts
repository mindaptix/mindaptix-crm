import { NextResponse } from "next/server";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { getOccupancySnapshot, OccupancyModel } from "@/features/ai-attendance/server";
import { parseOccupancy } from "@/features/ai-attendance/validation";
import { processDeskObservations } from "@/features/ai-attendance/desk-service";
import { validServiceToken } from "@/features/ai-attendance/service-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!["SUPER_ADMIN", "MANAGER"].includes(session.user.role)) return NextResponse.json({ error: "Access denied." }, { status: 403 });
  return NextResponse.json(await getOccupancySnapshot(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!await validServiceToken(request)) {
    return NextResponse.json({ error: "Invalid service token." }, { status: 401 });
  }
  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const counts = parseOccupancy(raw);
  if (!counts) return NextResponse.json({ error: "Provide integer personCount, occupiedDesks and totalDesks (0–1000). Occupied desks cannot exceed people or total desks." }, { status: 400 });
  const body = raw as Record<string, unknown>;
  const desks = body.desks;
  if (!Array.isArray(desks) || desks.length > 30 || desks.some(d => !d || typeof d.deskId !== "string" || d.deskId.length > 60 || ![true, false, null].includes(d.occupied)) || new Set(desks.map(d => d.deskId)).size !== desks.length) return NextResponse.json({ error: "Provide unique desk observations with deskId and occupied (true, false or null)." }, { status: 400 });
  const captured = typeof body.capturedAt === "string" ? Date.parse(body.capturedAt) : NaN;
  const now = new Date();
  if (!Number.isFinite(captured) || now.getTime() - captured > 15_000 || captured - now.getTime() > 5_000) return NextResponse.json({ error: "A fresh capturedAt timestamp is required." }, { status: 400 });
  await connectDb();
  const result = await OccupancyModel.create({ ...counts, recordedAt: now });
  await processDeskObservations(desks, now);
  return NextResponse.json({ ok: true, recordedAt: result.recordedAt.toISOString() }, { status: 201 });
}
