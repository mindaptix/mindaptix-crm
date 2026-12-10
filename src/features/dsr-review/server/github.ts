import "server-only";
import { parseGithubRepository, validGithubUsername, validGithubBranch, workDateWindow } from "../validation";
import type { CommitEvidence, GithubEvidence } from "../types";
import { fetchJson } from "./http";
import { getGithubToken } from "@/features/ai-settings/server/config";

type Commit = { sha: string; author?: { login?: string } | null; commit: { message: string; committer?: { date?: string } }; files?: { filename: string; additions: number; deletions: number; patch?: string }[] };
const MAX_BRANCHES = 30;
type Branch = { name?: string; commit?: { sha?: string } };
const OMIT_FILE = /(^|\/)(\.env(?:\..*)?|[^/]*(?:secret|credential)[^/]*|(?:package|pnpm|yarn)[-.]lock[^/]*)$|\.(pem|key|p12|pfx|map)$|\.min\.(js|css)$/i;

/**
 * A repository may be reviewed when any of these hold:
 * - DSR_GITHUB_ALLOWED_REPOS is unset/empty (no server-side restriction), or contains "*";
 * - it is listed in DSR_GITHUB_ALLOWED_REPOS as "owner/repo", or its owner is listed as "owner/*";
 * - it is linked to a CRM project (passed in as `linkedRepos`), so admins never need to edit env vars for project repos.
 */
export function isRepositoryAllowed(fullName: string, linkedRepos: string[] = []) {
  const name = fullName.toLowerCase();
  const owner = name.split("/")[0];
  const configured = (process.env.DSR_GITHUB_ALLOWED_REPOS ?? "").split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (!configured.length || configured.includes("*")) return true;
  if (configured.includes(name) || configured.includes(`${owner}/*`)) return true;
  return linkedRepos.some((item) => item.toLowerCase() === name);
}

/**
 * Repos where this GitHub user committed during the IST work date, found with GitHub commit search.
 * Search covers default branches only, so this is a discovery aid on top of the project-linked repos.
 * Restricted to the owners of CRM-linked repos (e.g. mindaptix) so unrelated personal repos are ignored.
 */
export async function discoverAuthorRepos(username: string, workDate: string, owners: string[], signal?: AbortSignal): Promise<string[]> {
  if (!validGithubUsername(username) || !owners.length) return [];
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const token = await getGithubToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const window = workDateWindow(workDate);
  const scope = [...new Set(owners.map((owner) => owner.toLowerCase()))].filter((owner) => /^[a-z0-9-]{1,39}$/.test(owner)).slice(0, 5).map((owner) => `user:${owner}`).join(" ");
  if (!scope) return [];
  const query = new URLSearchParams({ q: `author:${username} ${scope} committer-date:${window.start.replace(".000", "")}..${window.end.replace(".000", "")}`, per_page: "100" });
  try {
    const result = await fetchJson(`https://api.github.com/search/commits?${query}`, { headers, signal }) as { items?: { repository?: { html_url?: string } }[] };
    return [...new Set((result.items ?? []).map((item) => item.repository?.html_url ?? "").filter((url) => parseGithubRepository(url)))];
  } catch { return []; }
}

export async function collectGithubEvidence(repoUrl: string, username: string, branch: string, workDate: string, signal?: AbortSignal, linkedRepos: string[] = []): Promise<GithubEvidence> {
  const repo = parseGithubRepository(repoUrl);
  // username is optional: when empty, commits from every author are collected (the work is checked, not who pushed it).
  if (!repo || (username && !validGithubUsername(username)) || !validGithubBranch(branch)) throw new Error("DSR needs a valid repository and branch.");
  if (!isRepositoryAllowed(repo.fullName, linkedRepos)) throw new Error(`Repository ${repo.fullName} is not enabled for AI review. Link it to a CRM project (Projects → repository URLs), or add it to DSR_GITHUB_ALLOWED_REPOS on the server.`);
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const token = await getGithubToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const base = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`;
  let metadata: { default_branch?: string };
  try { metadata = await fetchJson(base, { headers, signal }) as { default_branch?: string }; }
  catch (error) {
    if (/\((401|403|404)\)/.test(String((error as { message?: unknown })?.message ?? ""))) {
      throw new Error(token
        ? "GitHub token can't read this repository (private repo outside the token's access). Give the token access to all mindaptix repositories."
        : "Private repository and no GitHub token is set. Add one in Settings → Kryvo AI → GitHub token.");
    }
    throw error;
  }
  if (!metadata.default_branch && !branch) throw new Error("Repository has no default branch.");
  const window = workDateWindow(workDate);
  // Employees often push to feature branches, so check every branch (DSR branch and default first), not only main.
  const branchRows = await fetchJson(`${base}/branches?per_page=100`, { headers, signal }).catch(() => []) as Branch[];
  const allBranches = [...new Set([branch, metadata.default_branch, ...(Array.isArray(branchRows) ? branchRows.map((row) => row.name) : [])].filter((name): name is string => Boolean(name)))];
  const checkedBranches = allBranches.slice(0, MAX_BRANCHES);
  const warnings = [username ? "GitHub author account was supplied in the DSR; commit timestamps and authorship are not proof of hours worked." : "Commits from all authors on this date were checked against the DSR, so some may be teammates' work. Commit timestamps are not proof of hours worked."];
  if (allBranches.length > checkedBranches.length) warnings.push(`${repo.fullName}: only ${MAX_BRANCHES} of ${allBranches.length} branches were checked.`);
  const candidates: Commit[] = [];
  let limited = false;
  for (let index = 0; index < checkedBranches.length; index += 6) {
    await Promise.all(checkedBranches.slice(index, index + 6).map(async (name) => {
      const query = new URLSearchParams({ sha: name, since: window.start, until: window.end, per_page: "100" });
      if (username) query.set("author", username);
      for (let page = 1; page <= 3; page++) {
        const rows = await fetchJson(`${base}/commits?${query}&page=${page}`, { headers, signal }).catch(() => []);
        if (!Array.isArray(rows)) break;
        candidates.push(...rows as Commit[]);
        if (rows.length < 100) break;
        if (page === 3) { limited = true; warnings.push("Commit pagination limit reached."); }
      }
    }));
  }
  const matching = [...new Map(candidates.filter((commit) => {
    const date = commit.commit?.committer?.date;
    return /^[a-f\d]{40}$/i.test(commit.sha) && (!username || commit.author?.login?.toLowerCase() === username.toLowerCase()) && date && new Date(date) >= new Date(window.start) && new Date(date) < new Date(window.end);
  }).map((commit) => [commit.sha, commit])).values()];
  const uniqueCandidates = new Set(candidates.map((commit) => commit.sha)).size;
  if (matching.length !== uniqueCandidates) warnings.push(username ? "Commits outside the IST date or without matching GitHub author attribution were excluded." : "Commits outside the IST date were excluded.");
  matching.sort((a, b) => String(b.commit?.committer?.date ?? "").localeCompare(String(a.commit?.committer?.date ?? "")));
  if (matching.length > 20) { limited = true; warnings.push(`${repo.fullName}: only the latest 20 of ${matching.length} commits were inspected.`); }
  const details: Commit[] = [];
  const selected = matching.slice(0, 20);
  for (let index = 0; index < selected.length; index += 5) {
    details.push(...await Promise.all(selected.slice(index, index + 5).map(async (commit) => await fetchJson(`${base}/commits/${commit.sha}`, { headers, signal }) as Commit)));
  }
  let remaining = 48_000;
  const commits: CommitEvidence[] = details.map((commit, index) => {
    if (commit.sha !== selected[index].sha) throw new Error("GitHub returned mismatched commit evidence.");
    const allFiles = commit.files ?? [];
    if (allFiles.length === 0 || allFiles.length > 25) limited = true;
    const files = allFiles.slice(0, 25).filter((file) => {
      if (OMIT_FILE.test(file.filename)) { limited = true; return false; }
      return true;
    }).map((file) => {
      const original = file.patch ?? "";
      const patch = original.slice(0, Math.min(4000, remaining));
      remaining -= patch.length;
      if (!original || patch.length < original.length) limited = true;
      return { filename: file.filename.slice(0, 300), additions: file.additions, deletions: file.deletions, patch };
    });
    return { sha: commit.sha, url: `${repo.url}/commit/${commit.sha}`, author: (commit.author?.login ?? "").slice(0, 39), message: commit.commit.message.slice(0, 1500), committedAt: commit.commit.committer?.date ?? "", files };
  });
  if (limited) warnings.push("Evidence is limited: file/diff limits, binary files or excluded sensitive/generated files. Scores are withheld when evidence is incomplete.");
  const branchLabel = checkedBranches.length > 1 ? `${checkedBranches.length} branches` : checkedBranches[0];
  return { repository: repo.url, branch: branchLabel, author: username, workDate, commits, limited, warnings };
}
