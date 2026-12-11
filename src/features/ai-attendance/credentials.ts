import "server-only";
import mongoose, { type Model, type InferSchemaType } from "mongoose";
import connectDb from "@/database/mongodb/connect";

const schema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  serviceTokenHash: { type: String, required: true, select: false },
  qrSigningSecret: { type: String, required: true, select: false },
  updatedBy: { type: String, required: true },
}, { timestamps: true });
type Credentials = InferSchemaType<typeof schema>;
export const AiCredentials = (mongoose.models.AiCredentials as Model<Credentials> | undefined) ?? mongoose.model<Credentials>("AiCredentials", schema);

export async function getQrSigningSecret() {
  const env = process.env.AI_ATTENDANCE_QR_SECRET;
  if (env && env.length >= 32) return env;
  await connectDb();
  const config = await AiCredentials.findOne({ key: "office" }).select("+qrSigningSecret").lean();
  if (!config?.qrSigningSecret) throw new Error("Office QR is not configured.");
  return config.qrSigningSecret;
}
