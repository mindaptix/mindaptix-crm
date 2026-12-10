// Pure verification rules shared by the server flow and tests. No I/O here.

export type VerificationVerdict = "VERIFIED" | "NEEDS_REVIEW" | "SUSPICIOUS";
export type WorkKind = "CODE" | "DESIGN" | "CONTENT" | "SEO" | "MARKETING" | "INFO" | "OTHER";
export type VerificationFlag = { code: string; message: string; severity: "warn" | "severe" };

export const QUICK_COMPLETION_MINUTES = 15;
const RANK: Record<VerificationVerdict, number> = { VERIFIED: 0, NEEDS_REVIEW: 1, SUSPICIOUS: 2 };

const VAGUE_NOTE = /^(done|ok|okay|completed?|finish(ed)?|fixed|resolved|ho ?gaya|ho gya|kar ?diya|kr diya|done sir|task done|work done|updated?|ready)[\s.!]*$/i;
const URL_PATTERN = /https:\/\/[^\s<>"')\]]+/gi;

export function worseVerdict(a: VerificationVerdict, b: VerificationVerdict): VerificationVerdict {
  return RANK[a] >= RANK[b] ? a : b;
}

/** Work kinds come from task labels; unlabeled tasks are inferred from their text. */
export function workKinds(labels: string[], text: string): WorkKind[] {
  const kinds = new Set<WorkKind>();
  for (const label of labels) {
    if (label === "DEV") kinds.add("CODE");
    else if (label === "DESIGN") kinds.add("DESIGN");
    else if (label === "CONTENT") kinds.add("CONTENT");
    else if (label === "SEO") kinds.add("SEO");
    else if (label === "ADS") kinds.add("MARKETING");
  }
  if (!kinds.size) {
    if (/\b(api|bug|code|deploy|frontend|backend|feature|component|react|next\.?js|node|database|endpoint|github|commit|repo|crm|integration|refactor)\b/i.test(text)) kinds.add("CODE");
    if (/\b(seo|meta (title|description|tag)|backlink|keyword|sitemap|schema markup|ranking|gsc|search console)\b/i.test(text)) kinds.add("SEO");
    if (/\b(design|logo|banner|creative|figma|mockup|thumbnail|ui\/ux)\b/i.test(text)) kinds.add("DESIGN");
    if (/\b(blog|content|article|caption|copywriting|script)\b/i.test(text)) kinds.add("CONTENT");
    if (/\b(ads?|campaign|meta ads|google ads|social media|instagram|facebook|linkedin)\b/i.test(text)) kinds.add("MARKETING");
  }
  return kinds.size ? [...kinds] : ["OTHER"];
}

export function extractUrls(...texts: string[]) {
  const urls = new Set<string>();
  for (const text of texts) for (const match of text.matchAll(URL_PATTERN)) urls.add(match[0].replace(/[.,;:]+$/, ""));
  return [...urls];
}

/** Proof links an employee typed: https only, no credentials, bounded. */
export function normalizeProofUrls(raw: string) {
  const out: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const value = part.trim();
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password || value.length > 500) continue;
      if (!out.includes(url.toString())) out.push(url.toString());
    } catch { /* ignore non-URLs */ }
    if (out.length >= 5) break;
  }
  return out;
}

export type RuleInput = {
  kinds: WorkKind[];
  createdAt: Date | null;
  completedAt: Date | null;
  completionNote: string;
  hasAttachments: boolean;
  proofUrlCount: number;
  repositoriesChecked: number;
  commitCount: number;
  urlsChecked: { ok: boolean }[];
};

/** Deterministic red flags. They never clear a task on their own, only raise its review level. */
export function ruleFlags(input: RuleInput): VerificationFlag[] {
  const flags: VerificationFlag[] = [];
  const minutes = input.createdAt && input.completedAt ? (input.completedAt.getTime() - input.createdAt.getTime()) / 60_000 : null;
  if (minutes !== null && minutes >= 0 && minutes < QUICK_COMPLETION_MINUTES) {
    flags.push({ code: "QUICK_COMPLETION", severity: "warn", message: `Marked complete ${Math.max(0, Math.round(minutes))} min after the task was created.` });
  }
  const note = input.completionNote.trim();
  if (!note) flags.push({ code: "NO_UPDATE", severity: "warn", message: "No completion note was written." });
  else if (VAGUE_NOTE.test(note) || note.length < 12) flags.push({ code: "VAGUE_UPDATE", severity: "warn", message: `Completion note is vague: "${note.slice(0, 60)}".` });

  const hasProof = input.hasAttachments || input.proofUrlCount > 0;
  if (input.kinds.includes("CODE")) {
    if (!input.repositoriesChecked) flags.push({ code: "NO_REPOSITORY", severity: "warn", message: "No GitHub repository is linked to this employee's projects or DSRs, so commits could not be checked." });
    else if (!input.commitCount) flags.push({ code: "NO_COMMITS", severity: "severe", message: "No commits were found in the linked repositories between task creation and completion." });
  }
  if (input.kinds.some((kind) => kind === "DESIGN" || kind === "CONTENT") && !hasProof) {
    flags.push({ code: "NO_PROOF", severity: "severe", message: "Design/content task has no screenshot, file or link as proof." });
  }
  if (input.kinds.some((kind) => kind === "SEO" || kind === "MARKETING")) {
    if (!input.proofUrlCount && !input.hasAttachments) flags.push({ code: "NO_LIVE_URL", severity: "warn", message: "No live URL or screenshot was submitted to confirm the change is live." });
  }
  const broken = input.urlsChecked.filter((row) => !row.ok).length;
  if (broken) flags.push({ code: "URL_UNREACHABLE", severity: "severe", message: `${broken} submitted link(s) could not be opened.` });
  return flags;
}

/** Verdict from rules alone: two severe signals, or a quick completion with a severe signal, is suspicious. */
export function ruleVerdict(flags: VerificationFlag[]): VerificationVerdict {
  const severe = flags.filter((flag) => flag.severity === "severe").length;
  const quick = flags.some((flag) => flag.code === "QUICK_COMPLETION");
  const vague = flags.some((flag) => flag.code === "VAGUE_UPDATE" || flag.code === "NO_UPDATE");
  if (severe >= 2 || (severe && (quick || vague)) || (quick && vague && flags.some((flag) => flag.code === "NO_REPOSITORY" || flag.code === "NO_LIVE_URL"))) return "SUSPICIOUS";
  if (flags.length) return "NEEDS_REVIEW";
  return "VERIFIED";
}

export type AiAssessment = { status: VerificationVerdict; score: number; summary: string; findings: string[] };

/** Validates Kryvo's JSON. Anything malformed is rejected rather than guessed. */
export function parseAiAssessment(content: string): AiAssessment {
  const cleaned = content.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Kryvo did not return JSON.");
  const value = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  const status = String(value.status ?? "").toUpperCase().replace(/[\s-]+/g, "_");
  if (status !== "VERIFIED" && status !== "NEEDS_REVIEW" && status !== "SUSPICIOUS") throw new Error("Kryvo returned an unknown status.");
  const score = Number(value.score);
  if (!Number.isFinite(score) || score < 0 || score > 100) throw new Error("Kryvo returned an invalid score.");
  const summary = typeof value.summary === "string" ? value.summary.trim().slice(0, 1500) : "";
  if (!summary) throw new Error("Kryvo returned no summary.");
  const findings = Array.isArray(value.findings) ? value.findings.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim().slice(0, 400)).slice(0, 10) : [];
  return { status, score: Math.round(score), summary, findings };
}

/** Final verdict is the stricter of Kryvo and the rules, so a confident AI cannot clear a red flag. */
export function finalVerdict(ai: AiAssessment | null, flags: VerificationFlag[]): VerificationVerdict {
  const rules = ruleVerdict(flags);
  if (!ai) return worseVerdict(rules, "NEEDS_REVIEW");
  return worseVerdict(ai.status, rules);
}
