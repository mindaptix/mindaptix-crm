import { jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import connectDb from "@/database/mongodb/connect";
import { AttendanceModel } from "@/database/mongodb/models/attendance";
import { formatIndiaDateKey } from "@/shared/lib/india-time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireSession();
  const currentMonth = formatIndiaDateKey().slice(0, 7);
  const month = new URL(request.url).searchParams.get("month")?.trim() || currentMonth;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return jsonError(400, { error: "month must be YYYY-MM." });
  }

  await connectDb();
  const records = await AttendanceModel.find({
    userId: session.user.id,
    dateKey: { $gte: `${month}-01`, $lte: `${month}-31` },
  })
    .sort({ dateKey: -1 })
    .lean();

  const rows = records.map((record) => ({
    id: record._id.toString(),
    dateKey: record.dateKey,
    status: record.status,
    workMode: record.workMode,
    checkInAt: record.checkInAt?.toISOString() ?? null,
    checkOutAt: record.checkOutAt?.toISOString() ?? null,
    workedMinutes: record.workedMinutes ?? 0,
    overtimeMinutes: record.overtimeMinutes ?? 0,
    isHalfDay: record.isHalfDay ?? false,
    isLate: record.isLate ?? false,
    lateByMinutes: record.lateByMinutes ?? 0,
    regularizationReason: record.regularizationReason ?? "",
  }));

  return jsonOk({
    month,
    summary: {
      markedDays: rows.length,
      completedDays: rows.filter((row) => row.status === "COMPLETED").length,
      lateDays: rows.filter((row) => row.isLate).length,
      halfDays: rows.filter((row) => row.isHalfDay).length,
      totalWorkedMinutes: rows.reduce((sum, row) => sum + row.workedMinutes, 0),
      totalOvertimeMinutes: rows.reduce((sum, row) => sum + row.overtimeMinutes, 0),
    },
    records: rows,
  });
}
