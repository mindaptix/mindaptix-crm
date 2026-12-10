import connectDb from "@/database/mongodb/connect";
import { UserModel } from "@/database/mongodb/models/user";
import { TaskModel } from "@/database/mongodb/models/task";
import { jsonOk } from "@/app/api/v1/_lib/http";
import { taskDeadline } from "@/features/tasks/deadline";
import { adminError, requireAdmin } from "../_lib";

export const dynamic = "force-dynamic";

/** GET /api/v1/admin/employees: active staff with open / overdue task counts. */
export async function GET() {
  try {
    await requireAdmin();
    await connectDb();
    const [users, open] = await Promise.all([
      UserModel.find({ status: "ACTIVE" }, { fullName: 1, email: 1, role: 1, designation: 1, department: 1 }).sort({ fullName: 1 }).lean(),
      TaskModel.find({ status: { $in: ["PENDING", "IN_PROGRESS", "REJECTED", "COMPLETED"] } }, { assignedUserId: 1, status: 1, dueDate: 1, deadlineAt: 1 }).lean(),
    ]);
    const now = new Date();
    return jsonOk({
      employees: users.map((user) => {
        const id = user._id.toString();
        const mine = open.filter((task) => task.assignedUserId === id);
        const active = mine.filter((task) => task.status !== "COMPLETED");
        return {
          id, fullName: user.fullName, email: user.email, role: user.role, designation: user.designation ?? "", department: user.department ?? "",
          openTasks: active.length,
          overdueTasks: active.filter((task) => { const d = taskDeadline(task); return Boolean(d && d < now); }).length,
          awaitingReview: mine.length - active.length,
        };
      }),
    });
  } catch (error) { return adminError(error); }
}
