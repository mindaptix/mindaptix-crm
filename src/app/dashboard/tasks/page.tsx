import { renderDashboardRoute } from "@/features/dashboard/router";
import { TaskViewTabs } from "@/features/tasks/components/task-view-tabs";

export default async function DashboardTasksPage() {
  const content = await renderDashboardRoute("tasks");
  return <><TaskViewTabs active="list" />{content}</>;
}
