import { NextResponse } from "next/server";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { AiDeskConfig, AiDeskSession } from "@/features/ai-attendance/desk-models";
import { verifyOfficeQr } from "@/features/ai-attendance/qr";
import { emptyDeskState } from "@/features/ai-attendance/break-engine";
import { AttendanceModel } from "@/database/mongodb/models/attendance";
import { checkInAttendance } from "@/features/dashboard/actions/attendance";
import { formatIndiaDateKey } from "@/shared/lib/india-time";
import { endDeskMonitoring } from "@/features/ai-attendance/desk-service";
import { getQrSigningSecret } from "@/features/ai-attendance/credentials";

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  let qrValid = false;
  try { qrValid = typeof body?.token === "string" && verifyOfficeQr(body.token, Date.now(), await getQrSigningSecret()); } catch { /* Not provisioned. */ }
  if (body?.consent !== true || !qrValid) return NextResponse.json({ error: "Scan a fresh office QR and confirm desk monitoring consent." }, { status: 400 });
  if (![body.lat,body.lng,body.accuracy].every(n => typeof n === "number" && Number.isFinite(n)) || Math.abs(body.lat)>90 || Math.abs(body.lng)>180 || body.accuracy<0) return NextResponse.json({ error: "Current office location is required." }, { status: 400 });
  await connectDb();
  const config = await AiDeskConfig.findOne({ key: "office" }).lean();
  const desk = config?.zones.find(z => z.userId === session.user.id && z.deskId === body.deskId);
  if (!desk) return NextResponse.json({ error: "Ask the Super Admin to assign your desk first." }, { status: 400 });
  if (desk.visibility === "LIMITED") return NextResponse.json({ error: "Your desk has limited camera visibility. Automatic break tracking is disabled until the camera view is improved." }, { status: 409 });
  const form = new FormData(); form.set("workMode", "OFFICE");
  for (const key of ["lat", "lng", "accuracy"]) form.set(key, String(body[key]));
  const result = await checkInAttendance(form);
  if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
  const dateKey = formatIndiaDateKey();
  const previous = await AiDeskSession.findOne({ userId: session.user.id, dateKey }).lean();
  if (previous?.monitoringEndedAt) return NextResponse.json({ error: "AI desk monitoring has ended for today. Regular attendance remains available; enable AI monitoring again on the next workday." }, { status: 409 });
  const record = await AttendanceModel.findOne({ userId: session.user.id, dateKey, status: "PRESENT", checkOutAt: null }).lean();
  if (!record || record.workMode !== "OFFICE") return NextResponse.json({ error: "An active office attendance is required." }, { status: 409 });
  await AiDeskSession.findOneAndUpdate({ userId: session.user.id, dateKey }, { $setOnInsert: { userId: session.user.id, dateKey, deskId: desk.deskId, attendanceId: record._id.toString(), consentAt: new Date(), revision: 0, state: emptyDeskState() } }, { upsert: true });
  return NextResponse.json({ ok: true, desk: desk.label });
}

export async function DELETE() {
  const session = await getCurrentSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!["SUPER_ADMIN", "MANAGER"].includes(session.user.role)) return NextResponse.json({ error: "Desk tracking is managed by the admin." }, { status: 403 });
  await connectDb();
  await endDeskMonitoring(session.user.id, formatIndiaDateKey());
  return NextResponse.json({ ok: true });
}
