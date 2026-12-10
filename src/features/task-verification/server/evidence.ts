import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { parseGithubRepository, validGithubUsername } from "@/features/dsr-review/validation";
import { fetchJson } from "@/features/dsr-review/server/http";
import { getGithubToken } from "@/features/ai-settings/server/config";

export type CommitEvidence = { sha: string; url: string; repository: string; author: string; message: string; committedAt: string; files: { filename: string; additions: number; deletions: number; patch: string }[] };
export type UrlEvidence = { url: string; status: number; ok: boolean; title: string; description: string; text: string };

type Commit = { sha: string; author?: { login?: string } | null; commit: { message: string; committer?: { date?: string } }; files?: { filename: string; additions: number; deletions: number; patch?: string }[] };
const OMIT_FILE = /(^|\/)(\.env(?:\..*)?|[^/]*(?:secret|credential)[^/]*|(?:package|pnpm|yarn)[-.]lock[^/]*)$|\.(pem|key|p12|pfx|map)$|\.min\.(js|css)$/i;
const MAX_REPOS = 3;
const MAX_BRANCHES = 8;
const MAX_DETAILED_COMMITS = 10;

async function githubHeaders() {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const token = await getGithubToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/**
 * Commits pushed to the linked repositories between `since` and `until`, on the default branch and up to
 * eight other branches. Filtered to the employee's GitHub login when it is known from their DSRs.
 */
export async function collectCommits(repoUrls: string[], username: string, since: Date, until: Date, signal: AbortSignal) {
  const headers = await githubHeaders();
  const author = validGithubUsername(username) ? username : "";
  const warnings: string[] = [];
  const commits: CommitEvidence[] = [];
  const repos = [...new Map(repoUrls.map((url) => parseGithubRepository(url)).filter((repo) => repo !== null).map((repo) => [repo.fullName.toLowerCase(), repo])).values()].slice(0, MAX_REPOS);
  if (!author) warnings.push("Employee's GitHub username is unknown (no DSR with a username), so commits from all authors were considered.");
  for (const repo of repos) {
    const base = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`;
    try {
      const metadata = await fetchJson(base, { headers, signal }) as { default_branch?: string };
      const branchRows = await fetchJson(`${base}/branches?per_page=50`, { headers, signal }) as { name?: string }[];
      const names = [metadata.default_branch, ...(Array.isArray(branchRows) ? branchRows.map((row) => row.name) : [])].filter((name): name is string => Boolean(name));
      const branches = [...new Set(names)].slice(0, MAX_BRANCHES + 1);
      const seen = new Map<string, Commit>();
      for (const branch of branches) {
        const query = new URLSearchParams({ sha: branch, since: since.toISOString(), until: until.toISOString(), per_page: "30" });
        if (author) query.set("author", author);
        const rows = await fetchJson(`${base}/commits?${query}`, { headers, signal });
        if (Array.isArray(rows)) for (const row of rows as Commit[]) if (/^[a-f\d]{40}$/i.test(row.sha)) seen.set(row.sha, row);
      }
      for (const commit of seen.values()) {
        commits.push({ sha: commit.sha, url: `${repo.url}/commit/${commit.sha}`, repository: repo.fullName, author: commit.author?.login ?? "", message: commit.commit.message.slice(0, 600), committedAt: commit.commit.committer?.date ?? "", files: [] });
      }
    } catch (error) {
      warnings.push(`${repo.fullName}: ${error instanceof Error ? error.message : "could not be read"}`);
    }
  }
  commits.sort((a, b) => b.committedAt.localeCompare(a.committedAt));
  // Diffs for the newest commits so Kryvo can judge whether the change is real or placeholder.
  let budget = 24_000;
  for (const commit of commits.slice(0, MAX_DETAILED_COMMITS)) {
    const repo = parseGithubRepository(`https://github.com/${commit.repository}`);
    if (!repo || budget <= 0) break;
    try {
      const detail = await fetchJson(`https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/commits/${commit.sha}`, { headers, signal }) as Commit;
      commit.files = (detail.files ?? []).filter((file) => !OMIT_FILE.test(file.filename)).slice(0, 15).map((file) => {
        const patch = (file.patch ?? "").slice(0, Math.min(2500, Math.max(0, budget)));
        budget -= patch.length;
        return { filename: file.filename.slice(0, 300), additions: file.additions, deletions: file.deletions, patch };
      });
    } catch { warnings.push(`Diff for ${commit.sha.slice(0, 7)} could not be loaded.`); }
  }
  if (commits.length > MAX_DETAILED_COMMITS) warnings.push(`Only the newest ${MAX_DETAILED_COMMITS} of ${commits.length} commits were inspected in detail.`);
  return { repositories: repos.map((repo) => repo.url), commits: commits.slice(0, 40), warnings };
}

function privateAddress(address: string) {
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const lower = address.toLowerCase();
  if (lower.startsWith("::ffff:")) return privateAddress(lower.slice(7));
  return lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80");
}

async function assertPublicUrl(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) throw new Error("Only public https links are checked.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("Private host.");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((row) => row.address);
  if (!addresses.length || addresses.some(privateAddress)) throw new Error("Private host.");
  return url;
}

const decode = (value: string) => value.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

/** Opens a submitted link (public https only, three redirects, 400 KB) and keeps its title and visible text. */
export async function checkUrl(raw: string, signal: AbortSignal): Promise<UrlEvidence> {
  let current = raw;
  try {
    for (let hop = 0; hop < 4; hop++) {
      const url = await assertPublicUrl(current);
      const response = await fetch(url, { redirect: "manual", cache: "no-store", headers: { "User-Agent": "MindaptixCRM-TaskVerifier/1.0", Accept: "text/html,*/*;q=0.5" }, signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) });
      if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
        current = new URL(response.headers.get("location")!, url).toString();
        await response.body?.cancel();
        continue;
      }
      const type = response.headers.get("content-type") ?? "";
      let body = "";
      if (type.includes("text/html") && response.body) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let length = 0;
        while (length < 400_000) {
          const item = await reader.read();
          if (item.done) break;
          chunks.push(item.value);
          length += item.value.length;
        }
        await reader.cancel();
        body = Buffer.concat(chunks).toString("utf8");
      } else await response.body?.cancel();
      const title = decode(body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").slice(0, 200);
      const description = decode(body.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1] ?? body.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i)?.[1] ?? "").slice(0, 400);
      const text = decode(body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")).slice(0, 2500);
      return { url: raw, status: response.status, ok: response.ok, title: title || (type.includes("image/") ? "(image)" : ""), description, text };
    }
    return { url: raw, status: 0, ok: false, title: "Too many redirects", description: "", text: "" };
  } catch (error) {
    return { url: raw, status: 0, ok: false, title: error instanceof Error ? error.message.slice(0, 120) : "Could not open", description: "", text: "" };
  }
}
