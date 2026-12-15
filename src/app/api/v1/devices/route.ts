import connectDb from "@/database/mongodb/connect";
import { DEVICE_PLATFORMS, DeviceTokenModel } from "@/database/mongodb/models/workforce/device-token";
import { getErrorStatus, jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = { token?: string; platform?: string; appVersion?: string };

async function readToken(request: Request) {
  const body = (await request.json().catch(() => null)) as Body | null;
  const token = String(body?.token ?? "").trim();
  if (!token || token.length > 4096) throw Object.assign(new Error("A valid push token is required."), { status: 400 });
  const platform = DEVICE_PLATFORMS.includes(body?.platform as (typeof DEVICE_PLATFORMS)[number]) ? String(body?.platform) : "other";
  return { token, platform, appVersion: String(body?.appVersion ?? "").slice(0, 40) };
}

/** Register (or move) this phone's FCM token to the signed-in user. */
export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const { token, platform, appVersion } = await readToken(request);
    await connectDb();
    await DeviceTokenModel.updateOne(
      { token },
      { $set: { userId: session.user.id, platform, appVersion, lastSeenAt: new Date() } },
      { upsert: true },
    );
    return jsonOk({ registered: true });
  } catch (error) {
    const status = getErrorStatus(error);
    return jsonError(status, { error: status < 500 && error instanceof Error ? error.message : "Could not register device." });
  }
}

/** Stop push notifications for this phone (called on logout). */
export async function DELETE(request: Request) {
  try {
    const session = await requireSession();
    const { token } = await readToken(request);
    await connectDb();
    await DeviceTokenModel.deleteOne({ token, userId: session.user.id });
    return jsonOk({ removed: true });
  } catch (error) {
    const status = getErrorStatus(error);
    return jsonError(status, { error: status < 500 && error instanceof Error ? error.message : "Could not remove device." });
  }
}
