import { isInfoRequestTask } from "./info-request";
import { matchTaskToProject } from "./project-match";

export { isInfoRequestTask };

export type RepoProject = { id: string; name: string; clientName: string; repositoryUrls: string[] };

const GITHUB_REPO = /https?:\/\/(www\.)?github\.com\/[\w.-]+\/[\w.-]+/i;

/**
 * Proof-of-work rule for a closure request: when the task names a GitHub repo, or belongs
 * to a project that has one, Kryvo checks commits there. Otherwise (WordPress, Shopify,
 * UI/design, content) the employee must give a link or a screenshot.
 */
export function taskHasLinkedRepo(task: { title: string; description?: string }, projects: RepoProject[]) {
  if (GITHUB_REPO.test(`${task.title} ${task.description ?? ""}`)) return true;
  const project = matchTaskToProject(task, projects);
  return Boolean(project?.repositoryUrls.some((url) => GITHUB_REPO.test(url)));
}

/** Closing needs a proof link or screenshot only for real work with no linked repo; info/update tasks never do. */
export function taskNeedsProofLink(task: { title: string; description?: string }, projects: RepoProject[]) {
  return !isInfoRequestTask(task) && !taskHasLinkedRepo(task, projects);
}
