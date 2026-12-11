import "server-only";
import mongoose, { type Model, type InferSchemaType } from "mongoose";
import connectDb from "@/database/mongodb/connect";
import { isOccupancyFresh } from "./validation";

const schema = new mongoose.Schema({
  personCount: { type: Number, required: true, min: 0 },
  occupiedDesks: { type: Number, required: true, min: 0 },
  totalDesks: { type: Number, required: true, min: 0 },
  recordedAt: { type: Date, required: true, default: Date.now },
});
schema.index({ recordedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });
type Occupancy = InferSchemaType<typeof schema>;
export const OccupancyModel = (mongoose.models.AiOccupancy as Model<Occupancy> | undefined) ?? mongoose.model<Occupancy>("AiOccupancy", schema);

export async function getOccupancySnapshot() {
  await connectDb();
  const latest = await OccupancyModel.findOne().sort({ recordedAt: -1 }).lean();
  return {
    connected: !!latest && isOccupancyFresh(latest.recordedAt),
    personCount: latest?.personCount ?? null,
    occupiedDesks: latest?.occupiedDesks ?? null,
    totalDesks: latest?.totalDesks ?? null,
    updatedAt: latest?.recordedAt.toISOString() ?? null,
  };
}
export type OccupancySnapshot = Awaited<ReturnType<typeof getOccupancySnapshot>>;
