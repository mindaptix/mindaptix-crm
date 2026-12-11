import { redirect } from "next/navigation";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import { EmployeeDeskCheckIn } from "@/features/ai-attendance/components";

export default async function VerifyDesk({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  const { token } = await searchParams;
  return <EmployeeDeskCheckIn token={token ?? ""} />;
}
