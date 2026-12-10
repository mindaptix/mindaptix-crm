import connectDb from "@/database/mongodb/connect";
import { TaskModel, TASK_STATUSES } from "@/database/mongodb/models/task";
import { UserModel } from "@/database/mongodb/models/user";
import { jsonOk, jsonError } from "@/app/api/v1/_lib/http";
import { taskDeadline } from "@/features/tasks/deadline";
import { adminError, istDateKey, requireAdmin, todayIst } from "../_lib";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/admin/tasks: tasks across all employees.
 * Query: employee=<name or id> · status=<STATUS>|open|all (default open) · date=YYYY-MM-DD|today (work/due date)
 *        q=<text in title/description> · limit (default 200, max 1000)
 * "open" = PENDING, IN_PROGRESS, REJECTED, plus COMPLETED (awaiting review).
 */
export async function GET(request: Request) {
  try {
    await requireAdmin();
    await connectDb();
    const url = new URL(request.url);
    const employee = (url.searchParams.get("employee") ?? "").trim();
    const status = (url.searchParams.get("status") ?? "open").trim().toUpperCase();
    const dateParam = (url.searchParams.get("date") ?? "").trim().toLowerCase();
    const q = (url.searchParams.get("q") ?? "").trim();
    const limit = Math.min(1000, Math.max(1, Number(url.searchParams.get("limit")) || 200));

    const users = await UserModel.find({}, { fullName: 1, email: 1 }).lean();
    const nameById = new Map(users.map((user) => [user._id.toString(), user.fullName]));
    const filter: Record<string, unknown> = {};
    if (employee) {
      const needle = employee.toLowerCase();
      const ids = users.filter((user) => user._id.toString() === employee || user.fullName.toLowerCase().includes(needle) || user.email.toLowerCase() === needle).map((user) => user._id.toString());
      if (!ids.length) return jsonError(404, { error: `No employee matches "${employee}".` });
      filter.assignedUserId = { $in: ids };
    }
    if (status === "OPEN") filter.status = { $in: ["PENDING", "IN_PROGRESS", "REJECTED", "COMPLETED"] };
    else if (status !== "ALL") {
      if (!TASK_STATUSES.includes(status as (typeof TASK_STATUSES)[number])) return jsonError(400, { error: "Invalid status." });
      filter.status = status;
    }
    if (dateParam) {
      const date = dateParam === "today" ? todayIst() : dateParam;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonError(400, { error: "date must be YYYY-MM-DD or today." });
      filter.$or = [{ workDate: date }, { dueDate: date }, { deadlineAt: { $gte: new Date(`${date}T00:00:00+05:30`), $lte: new Date(`${date}T23:59:59.999+05:30`) } }];
    }
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$and = [{ $or: [{ title: rx }, { description: rx }] }];
    }
    const tasks = await TaskModel.find(filter, { title: 1, status: 1, priority: 1, labels: 1, assignedUserId: 1, assignedByUserId: 1, workDate: 1, dueDate: 1, deadlineAt: 1, completedAt: 1, createdAt: 1, completionNote: 1, proofUrls: 1 })
      .sort({ createdAt: -1 }).limit(limit).lean();
    const now = new Date();
    return jsonOk({
      count: tasks.length,
      tasks: tasks.map((task) => {
        const deadline = taskDeadline(task);
        return {
          id: task._id.toString(), title: task.title, status: task.status, priority: task.priority, labels: task.labels ?? [],
          employee: nameById.get(task.assignedUserId) ?? task.assignedUserId, assignedBy: nameById.get(task.assignedByUserId) ?? task.assignedByUserId,
          workDate: task.workDate ?? "", dueDate: task.dueDate, deadlineAt: deadline?.toISOString() ?? null,
          overdue: Boolean(deadline && deadline < now && !["COMPLETED", "CLOSED", "FAILED"].includes(task.status)),
          createdOn: istDateKey(task.createdAt), completedAt: task.completedAt ? new Date(task.completedAt).toISOString() : null,
          completionNote: task.completionNote ?? "", proofUrls: task.proofUrls ?? [],
        };
      }),
    });
  } catch (error) { return adminError(error); }
}
