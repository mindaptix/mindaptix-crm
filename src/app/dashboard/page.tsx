import { AdminDashboardOverview, EmployeeDashboardOverview } from "@/features/dashboard/components";
import { CurrentWorkDashboard } from "@/features/dashboard/components/current-work-dashboard";
import { CeoHome } from "@/features/dashboard/ceo/ceo-home";
import { getCeoHomeData } from "@/features/dashboard/ceo/ceo-home-data";
import { getCurrentWork } from "@/features/dashboard/shared/current-work";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import { getEmployeeDashboardOverview } from "@/features/dashboard/roles";
import { getDisplayRoleLabel } from "@/features/dashboard/config";
import { DailyPlanner } from "@/features/tasks/components/daily-planner";
import { getDailyPlan } from "@/features/tasks/server/daily-plan";
import { formatIndiaDateKey } from "@/shared/lib/india-time";

export default async function DashboardPage() {
  const session = await getCurrentSession();
  if (!session) return null;
  if (session.user.role === "SUPER_ADMIN" && !session.impersonator) {
    const [work, ceo] = await Promise.all([getCurrentWork(session), getCeoHomeData(session)]);
    return <><CeoHome data={ceo} name={session.user.fullName} work={work} /><CurrentWorkDashboard belowCeoHome work={work} /></>;
  }
  if (session.user.role === "SUPER_ADMIN" || session.user.role === "MANAGER") {
    return <CurrentWorkDashboard work={await getCurrentWork(session)} />;
  }
  const overview = await getEmployeeDashboardOverview(session);
  if (session.user.role === "SALES") return <AdminDashboardOverview {...overview} />;
  const plan = await getDailyPlan(session.user.id, formatIndiaDateKey(new Date()));
  return (
    <EmployeeDashboardOverview
      overview={overview}
      planner={<DailyPlanner plan={plan} />}
      plannerFirst={!plan.ready}
      roleBadge={getDisplayRoleLabel(session.user.role)}
      userName={session.user.fullName}
    />
  );
}
