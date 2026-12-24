import { headers } from "next/headers";
import connectDb from "@/database/mongodb/connect";
import { SalaryAdjustmentModel } from "@/database/mongodb/models/workforce/salary-adjustment";
import { AuditLogModel } from "@/database/mongodb/models/system/audit-log";
import { jsonError, jsonOk } from "@/app/api/v1/_lib/http";
import { adminError, requireAdmin } from "../../_lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** DELETE /api/v1/admin/payroll/deductions?monthKey=YYYY-MM */
export async function DELETE(request: Request) {
  try {
    const session = await requireAdmin();
    const monthKey = new URL(request.url).searchParams.get("monthKey")?.trim() ?? "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) {
      return jsonError(400, { error: "monthKey must be in YYYY-MM format." });
    }

    await connectDb();
    const deductions = await SalaryAdjustmentModel.find({ monthKey, kind: "DEDUCTION" }, { userId: 1, amount: 1 }).lean();
    if (!deductions.length) return jsonOk({ success: "No manual deductions found for this month.", monthKey, removedCount: 0, removedAmount: 0 });

    const result = await SalaryAdjustmentModel.deleteMany({ monthKey, kind: "DEDUCTION" });
    const removedAmount = deductions.reduce((total, item) => total + item.amount, 0);
    const headerStore = await headers();
    await AuditLogModel.create({
      actorUserId: session.user.id,
      actorName: session.user.fullName,
      actorRole: session.user.role,
      action: "SALARY_DEDUCTIONS_REMOVED",
      targetName: `All employees — ${monthKey}`,
      detail: `Removed ${result.deletedCount} manual deduction(s), total ₹${removedAmount.toLocaleString("en-IN")}.`,
      ipAddress: headerStore.get("x-forwarded-for") ?? "",
    });

    return jsonOk({ success: "Manual deductions removed successfully.", monthKey, removedCount: result.deletedCount, removedAmount });
  } catch (error) {
    return adminError(error);
  }
}
