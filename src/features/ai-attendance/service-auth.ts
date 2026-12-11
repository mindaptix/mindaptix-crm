import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import connectDb from "@/database/mongodb/connect";
import { AiCredentials } from "./credentials";
export async function validServiceToken(request: Request) {
  const secret = process.env.AI_ATTENDANCE_INGEST_TOKEN;
  const supplied = request.headers.get("authorization") ?? "";
  if (!supplied.startsWith("Bearer ") || supplied.length < 39 || supplied.length > 263) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (secret && secret.length >= 32) return timingSafeEqual(digest(supplied.slice(7)), digest(secret));
  await connectDb();
  const config = await AiCredentials.findOne({ key: "office" }).select("+serviceTokenHash").lean();
  if (!config?.serviceTokenHash) return false;
  const expected = Buffer.from(config.serviceTokenHash, "hex"), actual = digest(supplied.slice(7));
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}
