"use server";

import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import connectDb from "@/database/mongodb/connect";
import { TaskModel } from "@/database/mongodb/models/task";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import { getAiRuntimeConfig } from "@/features/ai-settings/server/config";
import { pendingVerification, runTaskVerification } from "./server/verify";

/** Super Admin re-runs Kryvo on a completion request, e.g. after the employee adds proof or Kryvo was offline. */
export async function rerunTaskVerification(formData: FormData): Promise<{ error?: string; status?: string }> {
  const session = await getCurrentSession();
  if (!session || session.user.role !== "SUPER_ADMIN") return { error: "Only the Super Admin can run task verification." };
  const taskId = String(formData.get("taskId") ?? "");
  if (!mongoose.isValidObjectId(taskId)) return { error: "Invalid task." };
  await connectDb();
  const task = await TaskModel.findById(taskId, { status: 1, aiVerification: 1 }).lean();
  if (!task) return { error: "Task not found." };
  if (task.status !== "COMPLETED") return { error: "Only tasks waiting for closure can be verified." };
  if (task.aiVerification?.status === "RUNNING" && task.aiVerification.startedAt && task.aiVerification.startedAt.getTime() > Date.now() - 4 * 60_000) return { error: "Verification is already running." };
  if (!(await getAiRuntimeConfig()).kryvo.enabled) return { error: "Task verification is turned off in Settings." };
  await TaskModel.updateOne({ _id: taskId }, { $set: { aiVerification: pendingVerification() } });
  try {
    const status = await runTaskVerification(taskId);
    revalidatePath("/dashboard/tasks");
    revalidatePath("/dashboard");
    return status ? { status } : { error: "Verification could not start. Try again shortly." };
  } catch (error) {
    revalidatePath("/dashboard/tasks");
    return { error: error instanceof Error ? error.message : "Verification failed." };
  }
}
