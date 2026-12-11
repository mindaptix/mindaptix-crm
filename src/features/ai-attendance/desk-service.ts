import "server-only";
import { AiDeskConfig, AiDeskSession } from "./desk-models";
import { emptyDeskState, observeDesk, type DeskState } from "./break-engine";
import { AttendanceModel } from "@/database/mongodb/models/attendance";
import { formatIndiaDateKey } from "@/shared/lib/india-time";
import { NotificationModel } from "@/database/mongodb/models/system/notification";
import { UserModel } from "@/database/mongodb/models/user";

export const DAILY_BREAK_LIMIT_SECONDS = 60 * 60;
export const BREAK_LIMIT_TITLE = "You have reached your daily break time";
export const BREAK_LIMIT_MESSAGE = "You have used your full 1 hour break for today. If you leave your seat again and do not work, your salary will be deducted.";

export function totalBreakSeconds(state: DeskState, now: number) {
  return state.breakSeconds + (state.breakStartedAt !== null ? Math.max(0, Math.floor((now - state.breakStartedAt) / 1000)) : 0);
}

async function notifyBreakLimit(sessionId: unknown, userId: string, dateKey: string) {
  // Claim the notification first so concurrent observations send it only once.
  const claimed = await AiDeskSession.updateOne({ _id: sessionId, breakLimitNotifiedAt: null }, { $set: { breakLimitNotifiedAt: new Date() } });
  if (!claimed.modifiedCount) return;
  await NotificationModel.updateOne({ sourceKey: `break-limit:${dateKey}:${userId}` }, { $setOnInsert: { recipientUserId: userId, actorUserId: "system", type: "BREAK_LIMIT", title: BREAK_LIMIT_TITLE, message: BREAK_LIMIT_MESSAGE, actionUrl: "/dashboard/attendance", sourceKey: `break-limit:${dateKey}:${userId}` } }, { upsert: true });
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return;
  const user = await UserModel.findById(userId, { email: 1, fullName: 1 }).lean();
  if (!user?.email) return;
  try {
    await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: process.env.EMAIL_FROM, to: user.email, subject: BREAK_LIMIT_TITLE, text: `Hi ${user.fullName},\n\n${BREAK_LIMIT_MESSAGE}\n\nMindaptix CRM` }) });
  } catch { /* Notification is already stored in the CRM. */ }
}

// Every employee with an assigned desk is tracked automatically once they have
// an active office check-in today. No QR scan or per-employee opt-in is needed.
async function startAssignedSessions(dateKey: string) {
  const config = await AiDeskConfig.findOne({ key: "office" }).lean();
  const zones = (config?.zones ?? []).filter(z => z.visibility !== "LIMITED");
  if (!zones.length) return;
  const records = await AttendanceModel.find({ userId: { $in: zones.map(z => z.userId) }, dateKey, status: "PRESENT", checkOutAt: null, workMode: "OFFICE" }, { _id: 1, userId: 1 }).lean();
  for (const record of records) {
    const zone = zones.find(z => z.userId === String(record.userId));
    if (!zone) continue;
    try {
      await AiDeskSession.updateOne({ userId: zone.userId, dateKey }, { $setOnInsert: { userId: zone.userId, dateKey, deskId: zone.deskId, attendanceId: record._id.toString(), consentAt: new Date(), revision: 0, state: emptyDeskState() } }, { upsert: true });
    } catch { /* Desk already tracked for someone else today; leave for review. */ }
  }
}

export async function processDeskObservations(desks: { deskId: string; occupied: boolean | null }[], now: Date) {
  await startAssignedSessions(formatIndiaDateKey(now));
  const sessions = await AiDeskSession.find({ dateKey: formatIndiaDateKey(now), monitoringEndedAt: null }).lean();
  const active = await AttendanceModel.find({ _id: { $in: sessions.map(s => s.attendanceId) }, status: "PRESENT", checkOutAt: null }, { _id: 1 }).lean();
  const ids = new Set(active.map(a => a._id.toString()));
  for (const session of sessions) {
    if (!ids.has(session.attendanceId)) { await endDeskMonitoring(session.userId, session.dateKey); continue; }
    const observation = desks.find(d => d.deskId === session.deskId);
    const next = observeDesk(session.state as DeskState, observation?.occupied ?? null, now.getTime());
    await AiDeskSession.updateOne({ _id: session._id, revision: session.revision, monitoringEndedAt: null }, { $set: { state: next }, $inc: { revision: 1 } });
    if (!session.breakLimitNotifiedAt && totalBreakSeconds(next, now.getTime()) >= DAILY_BREAK_LIMIT_SECONDS) await notifyBreakLimit(session._id, session.userId, session.dateKey);
  }
}

export async function endDeskMonitoring(userId: string, dateKey: string) {
  await AiDeskSession.updateOne({ userId, dateKey, monitoringEndedAt: null }, { $set: { monitoringEndedAt: new Date(), "state.requiresReview": true }, $inc: { revision: 1 } });
}
