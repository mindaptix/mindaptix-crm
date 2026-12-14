import { NextResponse } from "next/server";
import connectDb from "@/database/mongodb/connect";
import { UserModel } from "@/database/mongodb/models/user";
import { SalaryModel } from "@/database/mongodb/models/workforce/salary";
import { hashPassword } from "@/features/auth/lib/password";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import type { UserRole } from "@/features/auth/lib/rbac";

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session || !["SUPER_ADMIN", "MANAGER"].includes(session.user.role)) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  const fullName = String(body.fullName ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const joiningDate = String(body.joiningDate ?? "").trim();
  const salary = Number(body.monthlySalary);
  const role = String(body.role ?? "EMPLOYEE");
  if (fullName.length < 2 || fullName.length > 80 || !/^\S+@\S+\.\S+$/.test(email) || !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{8,}$/.test(password) || !/^\d{4}-\d{2}-\d{2}$/.test(joiningDate) || !Number.isFinite(salary) || salary < 0 || salary > 10000000 || !["EMPLOYEE", "SALES", "MANAGER"].includes(role)) return NextResponse.json({ error: "Invalid employee details." }, { status: 400 });
  await connectDb();
  if (await UserModel.exists({ email })) return NextResponse.json({ error: "This email is already assigned to another account." }, { status: 409 });
  const created = await UserModel.create({ fullName, email, passwordHash: await hashPassword(password), role: role as UserRole, status: "ACTIVE", joiningDate: new Date(`${joiningDate}T00:00:00.000Z`), phone: "", techStack: [] });
  try {
    await SalaryModel.create({ userId: created._id.toString(), basicSalary: salary, hra: 0, transportAllowance: 0, medicalAllowance: 0, otherAllowances: 0, tds: 0, providentFund: 0, otherDeductions: 0, effectiveFrom: joiningDate, status: "ACTIVE", note: "Initial monthly salary", createdByUserId: session.user.id });
  } catch (error) {
    await UserModel.deleteOne({ _id: created._id });
    throw error;
  }
  return NextResponse.json({ ok: true, employee: { id: created._id.toString(), fullName, email, role, joiningDate, monthlySalary: salary } }, { status: 201 });
}
