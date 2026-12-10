import { redirect } from "next/navigation";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import { getDashboardNavItemsForRole, getDefaultDashboardHrefForRole } from "@/features/dashboard/config";
import { TaskBoard } from "@/features/tasks/components/task-board";
import { TaskViewTabs } from "@/features/tasks/components/task-view-tabs";
import { getTaskBoardData } from "@/features/tasks/server/board";
import { DailyPlanner } from "@/features/tasks/components/daily-planner";
import { getDailyPlan } from "@/features/tasks/server/daily-plan";
import { formatIndiaDateKey } from "@/shared/lib/india-time";

export const dynamic = "force-dynamic";

export default async function DashboardTaskBoardPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!getDashboardNavItemsForRole(session.user.role).some((item) => item.key === "tasks")) redirect(getDefaultDashboardHrefForRole(session.user.role));
  const isEmployee = session.user.role === "EMPLOYEE";
  const [data, plan] = await Promise.all([
    getTaskBoardData(session),
    isEmployee ? getDailyPlan(session.user.id, formatIndiaDateKey(new Date())) : Promise.resolve(null),
  ]);
  // The board is the employee landing page, so today's work plan must still be visible until it's done.
  return <><TaskViewTabs active="board" />{plan && !plan.ready ? <div className="px-3 pt-4 sm:px-7"><DailyPlanner plan={plan} /></div> : null}<TaskBoard data={data} /></>;
}
