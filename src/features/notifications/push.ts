import "server-only";
import { createSign } from "node:crypto";
import connectDb from "@/database/mongodb/connect";
import { DeviceTokenModel } from "@/database/mongodb/models/workforce/device-token";

/**
 * Firebase Cloud Messaging (HTTP v1) sender for the mobile app.
 *
 * Configure with FIREBASE_SERVICE_ACCOUNT_JSON (the service-account JSON, raw or base64),
 * or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY.
 * Without credentials every send is a silent no-op, so in-app notifications keep working.
 */

type ServiceAccount = { projectId: string; clientEmail: string; privateKey: string };

export type PushMessage = {
  title: string;
  body: string;
  /** String-only payload delivered to the app (e.g. type, actionUrl, taskId). */
  data?: Record<string, string>;
};

let cachedAccount: ServiceAccount | null | undefined;
let cachedAccessToken: { value: string; expiresAt: number } | null = null;

function readServiceAccount(): ServiceAccount | null {
  if (cachedAccount !== undefined) return cachedAccount;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  let account: ServiceAccount | null = null;
  if (raw) {
    try {
      const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
      const json = JSON.parse(text) as { project_id?: string; client_email?: string; private_key?: string };
      if (json.project_id && json.client_email && json.private_key) {
        account = { projectId: json.project_id, clientEmail: json.client_email, privateKey: json.private_key };
      }
    } catch {
      console.error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.");
    }
  } else if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    account = {
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    };
  }
  cachedAccount = account;
  return account;
}

export function isPushConfigured() {
  return readServiceAccount() !== null;
}

const base64Url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

async function getAccessToken(account: ServiceAccount) {
  if (cachedAccessToken && cachedAccessToken.expiresAt - 60_000 > Date.now()) return cachedAccessToken.value;
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(
    JSON.stringify({
      iss: account.clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const assertion = `${header}.${claims}.${base64Url(signer.sign(account.privateKey))}`;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error(`FCM auth failed (${response.status}).`);
  const json = (await response.json()) as { access_token: string; expires_in: number };
  cachedAccessToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

async function sendToToken(account: ServiceAccount, accessToken: string, token: string, message: PushMessage) {
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.projectId}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: message.title.slice(0, 160), body: message.body.slice(0, 500) },
        data: { title: message.title, body: message.body, ...(message.data ?? {}) },
        android: { priority: "HIGH", notification: { channel_id: "crm_alerts", sound: "default" } },
        apns: { payload: { aps: { sound: "default" } } },
      },
    }),
  });
  if (response.ok) return "sent" as const;
  // 404 / UNREGISTERED / INVALID_ARGUMENT on the token: the app was uninstalled or the token rotated.
  if (response.status === 404 || response.status === 400) return "invalid" as const;
  return "failed" as const;
}

/** Best-effort push to every device of the given users. Never throws. */
export async function sendPushToUsers(userIds: string[], message: PushMessage) {
  const account = readServiceAccount();
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (!account || ids.length === 0) return { sent: 0, configured: Boolean(account) };
  try {
    await connectDb();
    const devices = await DeviceTokenModel.find({ userId: { $in: ids } }, { token: 1 }).lean();
    if (devices.length === 0) return { sent: 0, configured: true };
    const accessToken = await getAccessToken(account);
    const results = await Promise.all(devices.map((device) => sendToToken(account, accessToken, device.token, message).catch(() => "failed" as const)));
    const invalid = devices.filter((_, index) => results[index] === "invalid").map((device) => device.token);
    if (invalid.length) await DeviceTokenModel.deleteMany({ token: { $in: invalid } });
    return { sent: results.filter((result) => result === "sent").length, configured: true };
  } catch (error) {
    console.error("sendPushToUsers failed", error);
    return { sent: 0, configured: true };
  }
}
