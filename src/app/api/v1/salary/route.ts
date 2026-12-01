import { jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import { getPayrollPageData } from "@/features/dashboard/server/page-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireSession();
  if (session.user.role !== "EMPLOYEE") {
    return jsonError(403, { error: "Only employees can view personal salary data." });
  }

  const payroll = await getPayrollPageData(session);
  return jsonOk({
    summaryCards: payroll.summaryCards,
    salary: payroll.salaryStructures[0] ?? null,
    payslips: payroll.payslips,
    projection: payroll.salaryProjection ?? null,
    deductionHistory: payroll.employeeDeductionHistory ?? [],
    selectedMonthKey: payroll.selectedMonthKey,
    availableMonthKeys: payroll.availableMonthKeys,
  });
}
