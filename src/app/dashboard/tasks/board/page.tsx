import { redirect } from "next/navigation";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import { getDashboardNavItemsForRole, getDefaultDashboardHrefForRole } from "@/features/dashboard/config";
import { TaskBoard } from "@/features/tasks/components/task-board";
import { TaskViewTabs } from "@/features/tasks/components/task-view-tabs";
import { getTaskBoardData } from "@/features/tasks/server/board";

export const dynamic = "force-dynamic";

export default async function DashboardTaskBoardPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!getDashboardNavItemsForRole(session.user.role).some((item) => item.key === "tasks")) redirect(getDefaultDashboardHrefForRole(session.user.role));
  const data = await getTaskBoardData(session);
  return <><TaskViewTabs active="board" /><TaskBoard data={data} /></>;
}
