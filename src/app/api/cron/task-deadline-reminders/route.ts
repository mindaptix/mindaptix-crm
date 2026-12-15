import { NextResponse } from "next/server";
import { sendTaskDeadlineReminders } from "@/features/notifications/deadline-reminders";
import { isPushConfigured } from "@/features/notifications/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Run every 15 minutes. Notifies employees (in CRM + mobile push) when a task deadline is near or just passed. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Unauthorized", { status: 401 });
  const result = await sendTaskDeadlineReminders();
  return NextResponse.json({ ...result, pushConfigured: isPushConfigured() });
}
