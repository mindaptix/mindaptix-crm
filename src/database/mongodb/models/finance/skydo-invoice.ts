import mongoose, { type InferSchemaType, type Model } from "mongoose";
import { baseSchemaOptions } from "@/database/mongodb/models/shared/schema-options";

/** Invoices imported from the Skydo dashboard export (Invoices > Download). Skydo has no public API. */
const skydoInvoiceSchema = new mongoose.Schema(
  {
    invoiceNo: { type: String, required: true, trim: true, maxlength: 80 },
    clientName: { type: String, trim: true, maxlength: 160, default: "" },
    status: { type: String, trim: true, maxlength: 40, default: "" },
    currency: { type: String, trim: true, uppercase: true, maxlength: 8, default: "" },
    amount: { type: Number, default: 0 },
    outstanding: { type: Number, default: 0 },
    invoiceDate: { type: String, trim: true, default: "" },
    dueDate: { type: String, trim: true, default: "" },
    paidDate: { type: String, trim: true, default: "" },
    inrReceived: { type: Number, default: 0 },
    /** Super Admin marked it paid in the CRM before Skydo's export showed it as paid. */
    markedPaidManually: { type: Boolean, default: false },
    projectId: { type: String, trim: true, default: "", index: true },
  },
  baseSchemaOptions,
);

skydoInvoiceSchema.index({ invoiceNo: 1 }, { unique: true });

export type SkydoInvoiceRecord = InferSchemaType<typeof skydoInvoiceSchema> & { _id: mongoose.Types.ObjectId };

export const SkydoInvoiceModel =
  (mongoose.models.SkydoInvoice as Model<SkydoInvoiceRecord> | undefined) ??
  mongoose.model<SkydoInvoiceRecord>("SkydoInvoice", skydoInvoiceSchema);
