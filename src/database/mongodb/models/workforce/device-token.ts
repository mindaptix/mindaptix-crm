import mongoose, { type InferSchemaType, type Model } from "mongoose";
import { baseSchemaOptions } from "@/database/mongodb/models/shared/schema-options";

export const DEVICE_PLATFORMS = ["android", "ios", "web", "other"] as const;

/** Firebase Cloud Messaging token registered by the mobile app for a signed-in user. */
const deviceTokenSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    token: { type: String, required: true, unique: true, maxlength: 4096 },
    platform: { type: String, enum: DEVICE_PLATFORMS, default: "other" },
    appVersion: { type: String, default: "", maxlength: 40 },
    lastSeenAt: { type: Date, default: () => new Date() },
  },
  baseSchemaOptions,
);

export type DeviceTokenRecord = InferSchemaType<typeof deviceTokenSchema> & { _id: mongoose.Types.ObjectId };

export const DeviceTokenModel =
  (mongoose.models.DeviceToken as Model<DeviceTokenRecord> | undefined) ??
  mongoose.model<DeviceTokenRecord>("DeviceToken", deviceTokenSchema);
