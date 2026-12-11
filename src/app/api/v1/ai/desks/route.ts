import { NextResponse } from "next/server";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { AiDeskConfig, AiDeskSession } from "@/features/ai-attendance/desk-models";
import { validServiceToken } from "@/features/ai-attendance/service-auth";
import { UserModel } from "@/database/mongodb/models/user";
import { formatIndiaDateKey } from "@/shared/lib/india-time";

export async function GET(request: Request) {
  const service = await validServiceToken(request);
  const session = service ? null : await getCurrentSession();
  if (!service && !session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  await connectDb();
  const config = await AiDeskConfig.findOne({ key: "office" }).lean();
  const leadership = session && ["SUPER_ADMIN", "MANAGER"].includes(session.user.role);
  const zones = (config?.zones ?? []).filter(z => service || leadership || z.userId === session?.user.id).map(z => service ? { deskId: z.deskId, x: z.x, y: z.y, width: z.width, height: z.height, visibility: z.visibility } : z);
  const filter = { dateKey: formatIndiaDateKey(), ...(!leadership ? { userId: session?.user.id ?? "no-user" } : {}) };
  const sessions = service ? [] : await AiDeskSession.find(filter).lean();
  const users = leadership ? await UserModel.find({ status: "ACTIVE" }, { fullName: 1 }).lean() : [];
  return NextResponse.json({ zones, sessions, users: users.map(u => ({ id: u._id.toString(), name: u.fullName })) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: Request) {
  const session = await getCurrentSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (session.user.role !== "SUPER_ADMIN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  let raw;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const zones = raw?.zones;
  if (Array.isArray(zones) && zones.some(z => z && z.visibility !== undefined && !["STANDARD", "LIMITED"].includes(z.visibility))) return NextResponse.json({ error: "Visibility must be STANDARD or LIMITED." }, { status: 400 });
  if (!Array.isArray(zones) || zones.length > 30 || zones.some(z => !z || !/^[a-zA-Z0-9_-]{1,60}$/.test(z.deskId) || typeof z.label !== "string" || !z.label.trim() || z.label.length > 80 || !/^[a-f0-9]{24}$/i.test(z.userId) || ![z.x,z.y,z.width,z.height].every(n => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1) || z.width <= 0 || z.height <= 0 || z.x + z.width > 1 || z.y + z.height > 1) || new Set(zones.map(z => z.deskId)).size !== zones.length || new Set(zones.map(z => z.userId)).size !== zones.length) return NextResponse.json({ error: "Use unique desk/user IDs and valid normalized rectangular zones (0–1)." }, { status: 400 });
  for (let i=0;i<zones.length;i++) for (let j=i+1;j<zones.length;j++) { const a=zones[i],b=zones[j]; if(a.x < b.x+b.width && b.x < a.x+a.width && a.y < b.y+b.height && b.y < a.y+a.height) return NextResponse.json({ error: "Desk zones must not overlap." }, { status: 400 }); }
  await connectDb();
  const count = await UserModel.countDocuments({ _id: { $in: zones.map(z => z.userId) }, status: "ACTIVE" });
  if (count !== zones.length) return NextResponse.json({ error: "Assign desks to active employees only." }, { status: 400 });
  const clean = zones.map(({deskId,label,userId,x,y,width,height,visibility}) => ({deskId,label,userId,x,y,width,height,visibility: visibility ?? "STANDARD"}));
  await AiDeskConfig.findOneAndUpdate({ key: "office" }, { $set: { zones: clean, updatedBy: session.user.id } }, { upsert: true });
  // Re-point today's live sessions to the new desks; drop sessions whose employee lost a desk.
  const dateKey = formatIndiaDateKey();
  await AiDeskSession.deleteMany({ dateKey, userId: { $nin: clean.map(z => z.userId) }, monitoringEndedAt: null });
  const live = await AiDeskSession.find({ dateKey }).lean();
  for (const s of live) { const z = clean.find(c => c.userId === s.userId); if (z && z.deskId !== s.deskId) await AiDeskSession.updateOne({ _id: s._id }, { $set: { deskId: "moving-" + s._id } }); }
  for (const s of live) { const z = clean.find(c => c.userId === s.userId); if (z && z.deskId !== s.deskId) await AiDeskSession.updateOne({ _id: s._id }, { $set: { deskId: z.deskId } }); }
  return NextResponse.json({ ok: true });
}
