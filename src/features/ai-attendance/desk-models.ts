import "server-only";
import mongoose, { type Model, type InferSchemaType } from "mongoose";

const zone = new mongoose.Schema({
  deskId: { type: String, required: true }, label: { type: String, required: true },
  userId: { type: String, required: true },
  visibility: { type: String, enum: ["STANDARD", "LIMITED"], default: "STANDARD" },
  x: { type: Number, required: true }, y: { type: Number, required: true },
  width: { type: Number, required: true }, height: { type: Number, required: true },
}, { _id: false });
const configSchema = new mongoose.Schema({ key: { type: String, unique: true }, zones: { type: [zone], default: [] }, updatedBy: String }, { timestamps: true });
type Config = InferSchemaType<typeof configSchema>;
export const AiDeskConfig = (mongoose.models.AiDeskConfig as Model<Config> | undefined) ?? mongoose.model<Config>("AiDeskConfig", configSchema);
const sessionSchema = new mongoose.Schema({
  userId: { type: String, required: true }, attendanceId: { type: String, required: true }, dateKey: { type: String, required: true },
  deskId: { type: String, required: true }, consentAt: { type: Date, required: true },
  revision: { type: Number, default: 0 }, state: { type: mongoose.Schema.Types.Mixed, required: true },
  monitoringEndedAt: { type: Date, default: null },
  breakLimitNotifiedAt: { type: Date, default: null },
  reviews: { type: [new mongoose.Schema({ actorId: String, reason: String, breakSeconds: Number, at: Date }, { _id: false })], default: [] },
}, { timestamps: true });
sessionSchema.index({ userId: 1, dateKey: 1 }, { unique: true });
sessionSchema.index({ deskId: 1, dateKey: 1 }, { unique: true });
type Session = InferSchemaType<typeof sessionSchema>;
export const AiDeskSession = (mongoose.models.AiDeskSession as Model<Session> | undefined) ?? mongoose.model<Session>("AiDeskSession", sessionSchema);
