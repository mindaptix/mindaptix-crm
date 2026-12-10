import { redirect } from "next/navigation";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import { getDashboardNavItemsForRole, getDefaultDashboardHrefForRole } from "@/features/dashboard/config";
import { TaskBoard } from "@/features/task-board/components/task-board";
import { getTaskBoardData } from "@/features/task-board/server/board-data";

export const dynamic = "force-dynamic";

export default async function DashboardBoardPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!getDashboardNavItemsForRole(session.user.role).some((item) => item.key === "board")) {
    redirect(getDefaultDashboardHrefForRole(session.user.role));
  }
  const data = await getTaskBoardData(session);
  return <TaskBoard data={data} />;
}
