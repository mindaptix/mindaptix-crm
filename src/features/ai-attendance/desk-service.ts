import "server-only";
import { AiDeskSession } from "./desk-models";
import { observeDesk, type DeskState } from "./break-engine";
import { AttendanceModel } from "@/database/mongodb/models/attendance";
import { formatIndiaDateKey } from "@/shared/lib/india-time";

export async function processDeskObservations(desks: { deskId: string; occupied: boolean | null }[], now: Date) {
  const sessions = await AiDeskSession.find({ dateKey: formatIndiaDateKey(now), monitoringEndedAt: null }).lean();
  const active = await AttendanceModel.find({ _id: { $in: sessions.map(s => s.attendanceId) }, status: "PRESENT", checkOutAt: null }, { _id: 1 }).lean();
  const ids = new Set(active.map(a => a._id.toString()));
  for (const session of sessions) {
    if (!ids.has(session.attendanceId)) { await endDeskMonitoring(session.userId, session.dateKey); continue; }
    const observation = desks.find(d => d.deskId === session.deskId);
    const next = observeDesk(session.state as DeskState, observation?.occupied ?? null, now.getTime());
    await AiDeskSession.updateOne({ _id: session._id, revision: session.revision, monitoringEndedAt: null }, { $set: { state: next }, $inc: { revision: 1 } });
  }
}

export async function endDeskMonitoring(userId: string, dateKey: string) {
  await AiDeskSession.updateOne({ userId, dateKey, monitoringEndedAt: null }, { $set: { monitoringEndedAt: new Date(), "state.requiresReview": true }, $inc: { revision: 1 } });
}
