import { redirect } from "next/navigation";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import { getDefaultDashboardHrefForRole } from "@/features/dashboard/config";

export default async function Home() {
  const session = await getCurrentSession();
  redirect(session ? getDefaultDashboardHrefForRole(session.user.role) : "/login");
}

