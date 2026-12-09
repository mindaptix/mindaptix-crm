import { redirect } from "next/navigation";
// Profit & Loss now lives inside the Payments tab.
export default function DashboardFinancePage() { redirect("/dashboard/payments"); }
