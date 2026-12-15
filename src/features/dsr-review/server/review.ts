import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { after } from "next/server";
import connectDb from "@/database/mongodb/connect";
import { DailyUpdateModel } from "@/database/mongodb/models/daily-update";
import { DsrAiReviewModel } from "@/database/mongodb/models/operations/dsr-ai-review";
import { ProjectModel } from "@/database/mongodb/models/project";
import type { AuthenticatedSession } from "@/features/auth/lib/auth-session";
import type { AiReviewResult, DsrReviewInput, ProviderAssessment } from "../types";
import { collectGithubEvidence } from "./github";
import { parseGithubRepository } from "../validation";
import { assessWithProvider, reviewConfiguration } from "./providers";

export class ReviewError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function sourceHash(input: DsrReviewInput & { reviewRevision?: string }) {
  return createHash("sha256").update(JSON.stringify([input.workDate, input.summary, input.accomplishments, input.blockers ?? "", input.githubRepoUrls ?? [input.githubRepoUrl ?? ""], input.githubUsername ?? "", input.githubBranch ?? "", input.reviewRevision ?? ""])).digest("hex");
}
async function loadDsr(session: AuthenticatedSession, id: string) {
  if (!["SUPER_ADMIN", "MANAGER"].includes(session.user.role)) throw new ReviewError("Only admins can review DSR evidence.", 403);
  if (!/^[a-f\d]{24}$/i.test(id)) throw new ReviewError("Invalid DSR ID.");
  await connectDb();
  const dsr = await DailyUpdateModel.findById(id).lean();
  if (!dsr) throw new ReviewError("DSR not found.", 404);
  return dsr;
}
/**
 * Repositories of the project this DSR belongs to (or, without a project, every active project the employee is assigned to).
 * A project can have several repos (app, backend, admin), so all of them are checked on the default branch.
 */
async function dsrProjectRepos(dsr: { projectId?: string | null; userId: string }) {
  const filter = dsr.projectId && /^[a-f\d]{24}$/i.test(dsr.projectId) ? { _id: dsr.projectId } : { assignedUserIds: dsr.userId, archivedAt: null };
  const projects = await ProjectModel.find(filter, { repositoryUrls: 1 }).lean();
  return projects.flatMap((project) => project.repositoryUrls ?? []).map((url) => parseGithubRepository(String(url).trim())?.url).filter((url): url is string => Boolean(url));
}
const MAX_REVIEW_REPOS = 25;
/** owner/repo names of every GitHub repository linked to a CRM project. These are approved for AI review automatically. */
async function projectLinkedRepos() {
  const projects = await ProjectModel.find({ "repositoryUrls.0": { $exists: true } }, { repositoryUrls: 1 }).lean();
  return [...new Set(projects.flatMap((project) => project.repositoryUrls ?? []).map((url) => parseGithubRepository(String(url).trim())?.fullName.toLowerCase()).filter((name): name is string => Boolean(name)))];
}
export async function getDsrReview(session: AuthenticatedSession, id: string) {
  const dsr = await loadDsr(session, id);
  const record = await DsrAiReviewModel.findById(id).lean();
  const currentHash = sourceHash(dsr);
  return {
    result: record?.sourceHash === currentHash && record.status === "ready" ? record.result as AiReviewResult : null,
    running: record?.status === "running" && record.sourceHash === currentHash && Boolean(record.startedAt && record.startedAt.getTime() > Date.now() - 180_000),
    error: record?.status === "error" && record.sourceHash === currentHash ? record.error : "",
    missingConfiguration: (await reviewConfiguration()).missing,
  };
}

type ReviewActor = { id: string; name: string };
type DsrRecord = Awaited<ReturnType<typeof loadDsr>>;

export async function runDsrReview(session: AuthenticatedSession, id: string, refresh: boolean): Promise<AiReviewResult> {
  const dsr = await loadDsr(session, id);
  return executeDsrReview(dsr, id, { id: session.user.id, name: session.user.fullName }, refresh);
}

/**
 * Runs Kryvo on a DSR right after the employee submits it, so the admin opens the DSR and the review is already there.
 * Skips quietly when the DSR has no linked repos (screenshot-only DSR) or Kryvo is not configured. Failures are saved on
 * the review record, where the admin sees them and can retry.
 */
export function scheduleDsrAutoReview(id: string) {
  after(async () => {
    try {
      await connectDb();
      const dsr = await DailyUpdateModel.findById(id).lean();
      if (!dsr) return;
      if ((await reviewConfiguration()).missing.length) return;
      await executeDsrReview(dsr, id, { id: "kryvo-auto", name: "Kryvo (auto on submit)" }, true);
    } catch (error) {
      if (error instanceof ReviewError && /no repository|already running|Wait one minute/.test(error.message)) return;
      console.error("[dsr-auto-review]", id, error instanceof Error ? error.message : error);
    }
  });
}

async function executeDsrReview(dsr: DsrRecord, id: string, actor: ReviewActor, refresh: boolean): Promise<AiReviewResult> {
  const hash = sourceHash(dsr);
  const submittedUrls = dsr.githubRepoUrls?.length ? dsr.githubRepoUrls : (dsr.githubRepoUrl ? [dsr.githubRepoUrl] : []);
  await connectDb();
  // Employee-submitted repos use the DSR branch; the project's other linked repos are checked on their default branch.
  const targets = new Map<string, { url: string; branch: string }>();
  for (const url of submittedUrls) { const repo = parseGithubRepository(String(url).trim()); if (repo) targets.set(repo.fullName.toLowerCase(), { url: repo.url, branch: dsr.githubBranch ?? "" }); }
  for (const url of await dsrProjectRepos(dsr)) { const repo = parseGithubRepository(url)!; if (!targets.has(repo.fullName.toLowerCase())) targets.set(repo.fullName.toLowerCase(), { url: repo.url, branch: "" }); }
  const repositories = [...targets.values()].slice(0, MAX_REVIEW_REPOS);
  if (!repositories.length) throw new ReviewError("This DSR has no repository and its project has no linked GitHub repos. Link the repos to the project or ask the employee to add one.");
  const missing = (await reviewConfiguration()).missing;
  if (missing.length) throw new ReviewError(`Configure ${missing.join(" and ")} on the server before running a review.`, 503);
  try { await DsrAiReviewModel.updateOne({ _id: id }, { $setOnInsert: { status: "idle" } }, { upsert: true }); }
  catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
  const existing = await DsrAiReviewModel.findById(id).lean();
  if (!refresh && existing?.status === "ready" && existing.sourceHash === hash && existing.result) return existing.result as AiReviewResult;
  if (existing?.finishedAt && existing.finishedAt.getTime() > Date.now() - 60_000) throw new ReviewError("Wait one minute before running another review.", 429);
  const leaseId = randomUUID();
  const startedAt = new Date();
  const locked = await DsrAiReviewModel.findOneAndUpdate({ _id: id, $and: [
    { $or: [{ status: { $ne: "running" } }, { startedAt: { $lt: new Date(Date.now() - 180_000) } }] },
    { $or: [{ finishedAt: null }, { finishedAt: { $lt: new Date(Date.now() - 60_000) } }] },
  ] }, { $set: { status: "running", sourceHash: hash, leaseId, startedAt, requestedBy: actor.id, error: "" } }, { returnDocument: "after" }).lean();
  if (!locked) throw new ReviewError("Review is already running. Check again shortly.", 409);
  try {
    const signal = AbortSignal.timeout(150_000);
    const linkedRepos = await projectLinkedRepos();
    const settled = await Promise.allSettled(repositories.map((target) => collectGithubEvidence(target.url, "", target.branch, dsr.workDate, signal, linkedRepos)));
    const evidenceRows = settled.flatMap((outcome) => outcome.status === "fulfilled" ? [outcome.value] : []);
    const repoFailures = settled.flatMap((outcome, index) => outcome.status === "rejected" ? [`${parseGithubRepository(repositories[index].url)?.fullName}: ${outcome.reason instanceof Error ? outcome.reason.message : "could not be read"}`] : []);
    if (!evidenceRows.length) throw (settled[0] as PromiseRejectedResult).reason;
    if (targets.size > repositories.length) evidenceRows[0].warnings.push(`Only the first ${MAX_REVIEW_REPOS} of ${targets.size} linked repositories were checked.`);
    if (repoFailures.length) evidenceRows[0].warnings.push(...repoFailures.map((failure) => `Repository skipped. ${failure}`));
    const evidence = {
      repository: evidenceRows.map((row) => row.repository).join(", "),
      branch: [...new Set(evidenceRows.map((row) => row.branch))].join(", "),
      author: "All authors",
      workDate: dsr.workDate,
      commits: evidenceRows.flatMap((row) => row.commits),
      limited: evidenceRows.some((row) => row.limited),
      warnings: [...new Set(evidenceRows.flatMap((row) => row.warnings))],
    };
    const assessments: ProviderAssessment[] = [];
    const warnings = [...evidence.warnings];
    if (evidence.commits.length) {
      const providers = ["kryvo"] as const;
      const outcomes = await Promise.allSettled(providers.map((provider) => assessWithProvider(provider, dsr, evidence, signal)));
      outcomes.forEach((outcome, index) => {
        if (outcome.status === "fulfilled") assessments.push(outcome.value);
        else warnings.push(`${providers[index]} assessment unavailable. Retry later or check the provider configuration.`);
      });
      if (!assessments.length) throw new ReviewError("Kryvo did not return a valid assessment. Check the Kryvo API key in Settings, then retry.", 502);
    } else warnings.push(`No commits on ${dsr.workDate} (IST) in: ${evidenceRows.map((row) => parseGithubRepository(row.repository)?.fullName ?? row.repository).join(", ")}. Check that the work was pushed to GitHub and the right repos are linked to the project. This does not prove no work was done; no zero score was assigned.`);
    if (assessments.length === 2 && assessments.every((row) => row.score !== null) && Math.abs(assessments[0].score! - assessments[1].score!) > 20) warnings.push("The two AI scores differ by more than 20 points. Admin review is needed to resolve the disagreement.");
    const result: AiReviewResult = {
      reviewedAt: new Date().toISOString(), reviewedBy: actor.name, sourceHash: hash,
      status: !evidence.commits.length || evidence.limited ? "inconclusive" : assessments.length ? "complete" : "partial",
      repository: evidence.repository, branch: evidence.branch, author: evidence.author, workDate: dsr.workDate,
      commits: evidence.commits.map((commit) => ({ sha: commit.sha, url: commit.url, author: commit.author ?? "", message: commit.message, committedAt: commit.committedAt, fileCount: commit.files.length })),
      assessments, warnings, fullDayAssessment: "Not verifiable from commits alone. Admin review required.",
    };
    const latest = await DailyUpdateModel.findById(id).lean();
    if (!latest || sourceHash(latest) !== hash) throw new ReviewError("DSR changed during review. Run a fresh review.", 409);
    const saved = await DsrAiReviewModel.updateOne({ _id: id, leaseId, sourceHash: hash }, { $set: { result, status: "ready", finishedAt: new Date() } });
    if (!saved.matchedCount) throw new ReviewError("This review was superseded by another run.", 409);
    return result;
  } catch (error) {
    const message = error instanceof ReviewError ? error.message : error instanceof Error && /^(Repository|DSR needs|Service |GitHub |Invalid work|Repository has)/.test(error.message) ? error.message : "Review failed. Check repository access and provider configuration, then retry.";
    await DsrAiReviewModel.updateOne({ _id: id, leaseId }, { $set: { status: "error", error: message, finishedAt: new Date() } });
    throw new ReviewError(message, error instanceof ReviewError ? error.status : 502);
  }
}
