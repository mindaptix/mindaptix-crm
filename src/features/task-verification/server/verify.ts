import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import connectDb from "@/database/mongodb/connect";
import { TaskModel } from "@/database/mongodb/models/task";
import { ProjectModel } from "@/database/mongodb/models/project";
import { DailyUpdateModel } from "@/database/mongodb/models/daily-update";
import { UserModel } from "@/database/mongodb/models/user";
import { createNotificationsForUsers } from "@/features/notifications/service";
import { getAiRuntimeConfig } from "@/features/ai-settings/server/config";
import { extractUrls, finalVerdict, ruleFlags, workKinds, type AiAssessment, type WorkKind } from "../rules";
import { isInfoRequestTask } from "@/features/tasks/proof-policy";
import { checkUrl, collectCommits, type CommitEvidence, type UrlEvidence } from "./evidence";
import { askKryvo } from "./kryvo";

const LEASE_MS = 4 * 60_000;

/** Called in the same update that moves a task to COMPLETED, so the UI shows "checking" straight away. */
export function pendingVerification() {
  return { status: "PENDING", requestedAt: new Date(), score: null, summary: "", findings: [], flags: [], commits: [], urlsChecked: [], repositories: [], aiAvailable: false, model: "", error: "", leaseId: "", startedAt: null, checkedAt: null };
}

/** Fields to add to a status update that moves a task to COMPLETED, or nothing when verification is off. */
export async function completionVerificationFields() {
  const config = await getAiRuntimeConfig();
  return config.kryvo.enabled ? { aiVerification: pendingVerification() } : {};
}

/** Runs verification after the response is sent, so employees never wait on GitHub or Kryvo. */
export function scheduleTaskVerification(taskId: string) {
  after(async () => {
    try { await runTaskVerification(taskId); }
    catch (error) { console.error("[task-verification]", taskId, error instanceof Error ? error.message : error); }
  });
}

async function repositoriesFor(userId: string, taskText: string) {
  const [projects, dsrs] = await Promise.all([
    ProjectModel.find({ assignedUserIds: userId, archivedAt: null }, { repositoryUrls: 1 }).lean(),
    DailyUpdateModel.find({ userId }, { githubRepoUrl: 1, githubRepoUrls: 1, githubUsername: 1 }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);
  const fromText = extractUrls(taskText).filter((url) => url.startsWith("https://github.com/")).map((url) => url.split("/").slice(0, 5).join("/"));
  const fromDsr = dsrs.flatMap((dsr) => (dsr.githubRepoUrls?.length ? dsr.githubRepoUrls : dsr.githubRepoUrl ? [dsr.githubRepoUrl] : []));
  const fromProjects = projects.flatMap((project) => project.repositoryUrls ?? []);
  // Repos named in the task itself come first, then the employee's recent DSR repos, then project repos.
  const repos = [...new Set([...fromText, ...fromDsr, ...fromProjects])];
  const username = dsrs.find((dsr) => dsr.githubUsername)?.githubUsername ?? "";
  return { repos, username };
}

export async function runTaskVerification(taskId: string) {
  await connectDb();
  const config = await getAiRuntimeConfig();
  if (!config.kryvo.enabled) return null;
  const leaseId = randomUUID();
  const locked = await TaskModel.findOneAndUpdate(
    { _id: taskId, status: "COMPLETED", $or: [{ "aiVerification.status": { $ne: "RUNNING" } }, { "aiVerification.startedAt": { $lt: new Date(Date.now() - LEASE_MS) } }] },
    { $set: { "aiVerification.status": "RUNNING", "aiVerification.leaseId": leaseId, "aiVerification.startedAt": new Date(), "aiVerification.error": "" } },
    { returnDocument: "after" },
  ).lean();
  if (!locked) return null;
  const task = locked;
  const signal = AbortSignal.timeout(150_000);
  try {
    const text = `${task.title}\n${task.description}\n${task.completionNote ?? ""}`;
    // Info/update tasks have no code or files to check: Kryvo judges the written reply only.
    const kinds: WorkKind[] = isInfoRequestTask(task) ? ["INFO"] : workKinds(task.labels ?? [], text);
    const completedAt = task.completedAt ?? new Date();
    const createdAt = task.createdAt ? new Date(task.createdAt) : null;
    const proofUrls = [...new Set([...(task.proofUrls ?? []), ...extractUrls(task.completionNote ?? "")])].slice(0, 5);

    let commits: CommitEvidence[] = [];
    let repositories: string[] = [];
    const warnings: string[] = [];
    if (kinds.includes("CODE")) {
      const { repos, username } = await repositoriesFor(task.assignedUserId, `${text}\n${proofUrls.join("\n")}`);
      // Work often starts before a task is logged, so look back 12 hours before creation (max 14 days).
      const since = new Date(Math.max((createdAt ?? completedAt).getTime() - 12 * 3_600_000, completedAt.getTime() - 14 * 86_400_000));
      const until = new Date(completedAt.getTime() + 2 * 3_600_000);
      const result = await collectCommits(repos, username, since, until, signal);
      commits = result.commits;
      repositories = result.repositories;
      warnings.push(...result.warnings);
    }
    const pageUrls = proofUrls.filter((url) => !url.startsWith("https://github.com/"));
    const urls: UrlEvidence[] = await Promise.all(pageUrls.slice(0, 3).map((url) => checkUrl(url, signal)));

    const flags = ruleFlags({
      kinds, createdAt, completedAt, completionNote: task.completionNote ?? "",
      hasAttachments: (task.attachments ?? []).length > 0, proofUrlCount: proofUrls.length,
      repositoriesChecked: repositories.length, commitCount: commits.length, urlsChecked: urls,
    });

    let ai: AiAssessment | null = null;
    let aiError = "";
    try {
      ai = await askKryvo(config.kryvo, {
        task: { title: task.title, description: task.description, labels: task.labels ?? [], workKinds: kinds, createdAt: createdAt?.toISOString() ?? "", completedAt: completedAt.toISOString(), dueDate: task.dueDate, checklist: task.checklist ?? [] },
        employee_update: { note: task.completionNote ?? "", proof_links: proofUrls, attachments: (task.attachments ?? []).map((item) => item.name) },
        rule_flags: flags.map((flag) => flag.message),
        github: kinds.includes("CODE") ? { repositories, commits, notes: warnings } : "not a code task",
        live_pages: urls,
      }, signal);
    } catch (error) {
      aiError = error instanceof Error ? error.message.slice(0, 300) : "Kryvo could not be reached.";
    }

    const status = finalVerdict(ai, flags);
    const summary = ai?.summary ?? `Kryvo was unavailable (${aiError}). Result is based on CRM rules only.`;
    const saved = await TaskModel.updateOne({ _id: taskId, "aiVerification.leaseId": leaseId }, { $set: {
      "aiVerification.status": status,
      "aiVerification.score": ai?.score ?? null,
      "aiVerification.summary": summary,
      "aiVerification.findings": [...(ai?.findings ?? []), ...warnings.slice(0, 4)],
      "aiVerification.flags": flags.map(({ code, message }) => ({ code, message })),
      "aiVerification.commits": commits.slice(0, 20).map(({ sha, url, message, repository, committedAt }) => ({ sha, url, message: message.split("\n")[0].slice(0, 200), repository, committedAt })),
      "aiVerification.urlsChecked": urls.map(({ url, status: code, ok, title }) => ({ url, status: code, ok, title })),
      "aiVerification.repositories": repositories,
      "aiVerification.aiAvailable": Boolean(ai),
      "aiVerification.model": ai ? config.kryvo.model : "",
      "aiVerification.error": aiError,
      "aiVerification.checkedAt": new Date(),
    } });

    if (saved.modifiedCount && status === "SUSPICIOUS") {
      const admins = await UserModel.find({ role: "SUPER_ADMIN", status: "ACTIVE" }, { _id: 1 }).lean();
      await createNotificationsForUsers(admins.map((user) => user._id.toString()), {
        actorUserId: task.assignedUserId,
        type: "TASK_COMMENT",
        title: "Kryvo flagged a task as suspicious",
        message: `"${task.title}" was marked complete but Kryvo could not find matching proof. Review it before closing.`,
        actionUrl: "/dashboard/tasks",
        sourceKey: `task-verification:${taskId}:${leaseId}`,
      });
    }
    return status;
  } catch (error) {
    await TaskModel.updateOne({ _id: taskId, "aiVerification.leaseId": leaseId }, { $set: { "aiVerification.status": "ERROR", "aiVerification.error": error instanceof Error ? error.message.slice(0, 300) : "Verification failed.", "aiVerification.checkedAt": new Date() } });
    throw error;
  }
}
