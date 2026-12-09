import mongoose, { type InferSchemaType, type Model } from "mongoose";
import { baseSchemaOptions } from "@/database/mongodb/models/shared/schema-options";

export const CLIENT_ACCOUNT_STATUSES = ["ACTIVE", "RECENT", "PROSPECT", "COMPLETED", "INACTIVE"] as const;
export type ClientAccountStatus = (typeof CLIENT_ACCOUNT_STATUSES)[number];

const contactSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 120, default: "" },
    whatsappName: { type: String, trim: true, maxlength: 120, default: "" },
    phone: { type: String, trim: true, maxlength: 40, default: "" },
    email: { type: String, trim: true, lowercase: true, maxlength: 160, default: "" },
    role: { type: String, trim: true, maxlength: 160, default: "" },
  },
  { _id: false },
);

const engagementSchema = new mongoose.Schema(
  {
    project: { type: String, trim: true, maxlength: 160, default: "" },
    whatsappGroup: { type: String, trim: true, maxlength: 200, default: "" },
    status: { type: String, enum: CLIENT_ACCOUNT_STATUSES, default: "ACTIVE" },
    lastActivity: { type: String, trim: true, default: "" },
  },
  { _id: false },
);

/** One row per client company (current, old or prospect), with all its contacts and projects. */
const clientAccountSchema = new mongoose.Schema(
  {
    companyName: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
    status: { type: String, enum: CLIENT_ACCOUNT_STATUSES, default: "ACTIVE", required: true, index: true },
    referral: { type: String, trim: true, maxlength: 120, default: "" }, // Direct / Via partner
    source: { type: String, trim: true, maxlength: 120, default: "" }, // WhatsApp / Gmail
    monthlyValueInr: { type: Number, default: 0, min: 0 },
    lastActivity: { type: String, trim: true, default: "" }, // YYYY-MM-DD
    notes: { type: String, trim: true, maxlength: 4000, default: "" },
    engagements: { type: [engagementSchema], default: [] },
    contacts: { type: [contactSchema], default: [] },
  },
  baseSchemaOptions,
);

clientAccountSchema.index({ companyName: 1 }, { unique: true });

export type ClientAccountRecord = InferSchemaType<typeof clientAccountSchema> & { _id: mongoose.Types.ObjectId };

export const ClientAccountModel =
  (mongoose.models.ClientAccount as Model<ClientAccountRecord> | undefined) ??
  mongoose.model<ClientAccountRecord>("ClientAccount", clientAccountSchema);
