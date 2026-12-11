import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
function secret() {
  const key = process.env.AI_ATTENDANCE_QR_SECRET;
  if (!key || key.length < 32) throw new Error("Office QR is not configured.");
  return key;
}
export function createOfficeQr(now = Date.now(), key = secret()) {
  const payload = Buffer.from(JSON.stringify({ office: "mindaptix", expires: now + 90_000 })).toString("base64url");
  return `${payload}.${createHmac("sha256", key).update(payload).digest("base64url")}`;
}
export function verifyOfficeQr(token: string, now = Date.now(), key?: string) {
  try {
    if (token.length > 512) return false;
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra) return false;
    const expected = createHmac("sha256", key ?? secret()).update(payload).digest();
    const actual = Buffer.from(signature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
    const value = JSON.parse(Buffer.from(payload, "base64url").toString());
    return value.office === "mindaptix" && typeof value.expires === "number" && value.expires > now && value.expires <= now + 90_000;
  } catch { return false; }
}
