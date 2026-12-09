import mongoose, { type InferSchemaType, type Model } from "mongoose";
import { baseSchemaOptions } from "@/database/mongodb/models/shared/schema-options";

export const FINANCE_ENTRY_KINDS = ["REVENUE", "EXPENSE"] as const;
// REVENUE: RECURRING (monthly retainer), TEMPORARY (monthly but not long-term), ONE_TIME (project), PROSPECT (not yet won)
// EXPENSE: SALARY, RENT, FREELANCER, MISC
export const FINANCE_CATEGORIES = ["RECURRING", "TEMPORARY", "ONE_TIME", "PROSPECT", "SALARY", "RENT", "FREELANCER", "MISC"] as const;
export const FINANCE_CURRENCIES = ["INR", "USD_HOURLY"] as const;

export type FinanceEntryKind = (typeof FINANCE_ENTRY_KINDS)[number];
export type FinanceCategory = (typeof FINANCE_CATEGORIES)[number];
export type FinanceCurrency = (typeof FINANCE_CURRENCIES)[number];

const financeEntrySchema = new mongoose.Schema(
  {
    kind: { type: String, enum: FINANCE_ENTRY_KINDS, required: true, index: true },
    category: { type: String, enum: FINANCE_CATEGORIES, required: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    currency: { type: String, enum: FINANCE_CURRENCIES, default: "INR", required: true },
    // INR: monthly amount (or total project value for ONE_TIME)
    amountInr: { type: Number, default: 0, min: 0 },
    // USD_HOURLY: amount = rate x hours/day x days/month x (1 - fee%) x usdInrRate
    hourlyUsd: { type: Number, default: 0, min: 0 },
    hoursPerDay: { type: Number, default: 0, min: 0 },
    daysPerMonth: { type: Number, default: 0, min: 0 },
    platformFeePercent: { type: Number, default: 0, min: 0, max: 100 },
    usdInrRate: { type: Number, default: 0, min: 0 },
    // ONE_TIME: how much of amountInr is already received
    receivedInr: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
    notes: { type: String, trim: true, maxlength: 600, default: "" },
    projectId: { type: String, trim: true, default: "", index: true },
    createdByUserId: { type: String, default: "" },
  },
  baseSchemaOptions,
);

financeEntrySchema.index({ kind: 1, category: 1, name: 1 });

export type FinanceEntryRecord = InferSchemaType<typeof financeEntrySchema> & { _id: mongoose.Types.ObjectId };

export const FinanceEntryModel =
  (mongoose.models.FinanceEntry as Model<FinanceEntryRecord> | undefined) ??
  mongoose.model<FinanceEntryRecord>("FinanceEntry", financeEntrySchema);
