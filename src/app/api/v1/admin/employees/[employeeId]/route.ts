import { NextResponse } from "next/server";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { UserModel } from "@/database/mongodb/models/user";

export async function PATCH(request: Request, { params }: { params: Promise<{ employeeId: string }> }) {
  const session = await getCurrentSession();
  if (!session || !["SUPER_ADMIN", "MANAGER"].includes(session.user.role)) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const { employeeId } = await params;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  const fullName = String(body.fullName ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const phone = String(body.phone ?? "").trim();
  const techStack = Array.isArray(body.techStack) ? body.techStack.map(String).map(s => s.trim()).filter(Boolean).slice(0, 30) : [];
  if (fullName.length < 2 || fullName.length > 80 || !/^\S+@\S+\.\S+$/.test(email) || (phone && !/^[0-9+\-()\s]{7,20}$/.test(phone))) return NextResponse.json({ error: "Invalid employee profile." }, { status: 400 });
  await connectDb();
  if (await UserModel.exists({ email, _id: { $ne: employeeId } })) return NextResponse.json({ error: "This email is already assigned to another account." }, { status: 409 });
  const user = await UserModel.findByIdAndUpdate(employeeId, { $set: { fullName, email, phone, techStack, department: String(body.department ?? ""), designation: String(body.designation ?? "") } }, { new: true, projection: { fullName: 1, email: 1, phone: 1, techStack: 1, department: 1, designation: 1 } }).lean();
  if (!user) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  return NextResponse.json({ ok: true, employee: user });
}
