import mongoose, { type InferSchemaType, type Model } from "mongoose";
import { baseSchemaOptions } from "@/database/mongodb/models/shared/schema-options";
import { TASK_DESCRIPTION_MAX_LENGTH } from "@/features/tasks/constants";

export const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED", "CLOSED", "REJECTED", "FAILED"] as const;
export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export const TASK_LABELS = ["SEO", "DESIGN", "DEV", "ADS", "CONTENT", "SALES"] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type TaskLabel = (typeof TASK_LABELS)[number];

const taskAttachmentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 260,
    },
  },
  { _id: false },
);

const taskCommentSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    role: {
      type: String,
      required: true,
      trim: true,
      maxlength: 24,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 600,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  { _id: true },
);

// Written by the assignee when a deadline passes: why it slipped and the new committed deadline.
const taskDelayExplanationSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    userName: { type: String, required: true, trim: true, maxlength: 80 },
    reason: { type: String, required: true, trim: true, minlength: 10, maxlength: 500 },
    previousDeadlineAt: { type: Date, default: null },
    newDeadlineAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now, required: true },
  },
  { _id: false },
);

const taskChecklistItemSchema = new mongoose.Schema({ title: { type: String, required: true, trim: true, maxlength: 240 }, completed: { type: Boolean, default: false } }, { _id: false });

export const TASK_VERIFICATION_STATUSES = ["PENDING", "RUNNING", "VERIFIED", "NEEDS_REVIEW", "SUSPICIOUS", "ERROR"] as const;
export type TaskVerificationStatus = (typeof TASK_VERIFICATION_STATUSES)[number];

// Kryvo AI verification of a completion request. Written only by the server-side verification flow.
const taskVerificationSchema = new mongoose.Schema(
  {
    status: { type: String, enum: TASK_VERIFICATION_STATUSES, default: "PENDING" },
    score: { type: Number, default: null },
    summary: { type: String, default: "", maxlength: 2000 },
    findings: { type: [String], default: [] },
    flags: { type: [{ code: { type: String, required: true }, message: { type: String, required: true, maxlength: 400 }, _id: false }], default: [] },
    commits: { type: [{ sha: String, url: String, message: String, repository: String, committedAt: String, _id: false }], default: [] },
    urlsChecked: { type: [{ url: String, status: Number, ok: Boolean, title: String, _id: false }], default: [] },
    repositories: { type: [String], default: [] },
    aiAvailable: { type: Boolean, default: false },
    model: { type: String, default: "" },
    error: { type: String, default: "", maxlength: 400 },
    leaseId: { type: String, default: "" },
    requestedAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    checkedAt: { type: Date, default: null },
  },
  { _id: false },
);

const taskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 160,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 6,
      maxlength: TASK_DESCRIPTION_MAX_LENGTH,
    },
    assignedUserId: {
      type: String,
      required: true,
      index: true,
    },
    assignedByUserId: {
      type: String,
      required: true,
    },
    workDate: { type: String, default: "", index: true },
    dueDate: {
      type: String,
      required: true,
    },
    deadlineAt: { type: Date, default: null },
    deadlineMissedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: "PENDING",
      required: true,
    },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: "MEDIUM",
      required: true,
    },
    labels: {
      type: [String],
      default: [],
      validate: {
        validator: (value: string[]) => value.every((label) => TASK_LABELS.includes(label as TaskLabel)),
        message: "Invalid task labels.",
      },
    },
    attachments: {
      type: [taskAttachmentSchema],
      default: [],
    },
    comments: {
      type: [taskCommentSchema],
      default: [],
    },
    checklist: { type: [taskChecklistItemSchema], default: [] },
    delayExplanations: { type: [taskDelayExplanationSchema], default: [] },
    completedAt: {
      type: Date,
      default: null,
    },
    // Employee's own words and proof links sent with a completion request; used by Kryvo verification.
    completionNote: { type: String, trim: true, maxlength: 1000, default: "" },
    proofUrls: { type: [String], default: [] },
    aiVerification: { type: taskVerificationSchema, default: null },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  baseSchemaOptions,
);

taskSchema.index({ assignedByUserId: 1, status: 1, createdAt: -1 });
taskSchema.index({ assignedUserId: 1, status: 1, createdAt: -1 });
taskSchema.index({ assignedUserId: 1, dueDate: 1, status: 1 });
taskSchema.index({ priority: 1, status: 1, dueDate: 1 });
taskSchema.index({ "aiVerification.status": 1, completedAt: -1 });

export type TaskRecord = InferSchemaType<typeof taskSchema> & {
  _id: mongoose.Types.ObjectId;
};

// A long-running dev server may hold a Task model compiled before the verification fields existed.
const cachedTaskModel = mongoose.models.Task as Model<TaskRecord> | undefined;
if (cachedTaskModel && !cachedTaskModel.schema.path("aiVerification")) delete mongoose.models.Task;

export const TaskModel =
  ((mongoose.models.Task as Model<TaskRecord> | undefined) ??
    mongoose.model<TaskRecord>("Task", taskSchema));
