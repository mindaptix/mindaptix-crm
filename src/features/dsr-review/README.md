# DSR AI evidence review

Employees submit a GitHub repository URL, their GitHub username and an optional branch with each code DSR. For non-code work, they must upload at least one screenshot instead. Screenshot-only DSRs remain available for manual admin review; GitHub evidence is required for commit verification. The author account is self-reported, so the admin must confirm its attribution before running a review.

**Automatic review on submit:** when an employee saves a DSR, Kryvo reviews it in the background (`next/server` `after`), so the result is already waiting when an admin opens the report. It is skipped for DSRs with no linked repository (screenshot-only work) and when Kryvo is not configured; errors are stored on the review record and shown to the admin. If an employee edits the DSR within a minute of the last review, the auto-run is skipped by the cooldown and the admin can press refresh.

In **DSR → employee report → AI evidence review**, an admin or super admin can also run or refresh the assessment. Kryvo evaluates bounded GitHub evidence and produces an evidence-alignment score with claim-by-claim commit citations. Kryvo can be configured as an optional second reviewer. Scores are advisory, are not used for payroll or disciplinary automation, and do not measure hours worked. The UI explicitly states that a full day of effort cannot be established from commits alone.

## Server configuration

Copy the DSR settings from the root `.env.example` into the deployment environment or an ignored `.env.local` file:

- Kryvo API key (Settings → Kryvo AI, or `KRYVO_API_KEY`), plus optional `KRYVO_API_URL` / `KRYVO_MODEL`
- `DSR_GITHUB_ALLOWED_REPOS` (optional): extra comma-separated `owner/repository` names approved to share bounded diffs with Kryvo. Any repository linked to a CRM project (Projects → repository URLs) is approved automatically, so no env change is needed when a project gets a new repo. `owner/*` approves a whole account or organisation, `*` approves everything, and leaving the variable blank applies no restriction.
- GitHub token: optional for public repositories; required for private ones. Save it in **Settings → Kryvo AI → GitHub token** (encrypted at rest), or set `GITHUB_TOKEN` on the server. Use a fine-grained token with resource owner `mindaptix`, access to all repositories, and Contents read-only.

Keys are server-only. Never put them into `NEXT_PUBLIC_*`, client forms, commits or logs. Restart the app after configuring environment values. The feature fails clearly when credentials, model access or repository permissions are missing. It does not silently invent a score or bypass failed access checks.

## Evidence and limits

The work-date window is midnight-to-midnight IST, converted to UTC. Every repo linked to the DSR's project is checked (or, when the DSR has no project, every active project the employee is assigned to), plus any repo the employee typed, up to 25 repos. In each repo, all branches (up to 30, DSR branch and default first) are queried for commits from every author on that IST date; the review checks the work, not who pushed it. Returned commits are additionally checked for exact GitHub author login and committer timestamp within the half-open IST day window. This does not prove the actual time of work; author identities and commit dates are not an attendance record. Other branches, unpushed work, meetings, testing and research may be absent from the evidence.

Requests use only fixed GitHub and provider API hosts, reject redirects and enforce byte/time limits. A run has a 150-second budget and a route maximum of 180 seconds; deployments must support this duration. Commit fetching is capped at three 100-item pages and twenty detailed commits. Each commit uses at most twenty-five files, each patch at most 4,000 characters, and total patches at most 48,000 characters. Common secret/config/key files, lockfiles, maps and minified assets are excluded. This filter is not a full secret scanner; approved repositories must be suitable for sharing with the configured providers. Missing or truncated evidence is flagged and scores are withheld.

Provider requests contain DSR summary/accomplishments/blockers and bounded commit evidence, not employee emails, attachments, or provider credentials. All report text and repository content is treated as untrusted data by the review prompt. Providers have no tools. Structured outputs are validated again on the server; invented commit citations, invalid scores and incomplete responses are rejected. Kryvo Responses uses `store: false`.

No commits yields **inconclusive**, not zero. A single provider failure yields **partial** with the surviving assessment explicitly labelled. Both failures show a retryable error. Scores differing by more than twenty points produce a disagreement notice. No automatic average or full-day verdict is generated.

## Using a self-hosted model (Ollama, e.g. Qwen3 30B)

The CRM talks to any OpenAI-compatible `/chat/completions` endpoint. In Settings → Kryvo AI set the URL to the Kryvo gateway (or directly to `http://<ollama-host>:11434/v1/chat/completions`) and the model to the exact `ollama list` name, e.g. `qwen3:30b-a3b-instruct-2507-q4_K_M`. Notes:

- **Context length.** A DSR payload can reach ~15k tokens (48k characters of diffs plus instructions). Ollama's default context is 4k on GPUs under 24 GB and silently truncates the prompt. Start the server with `OLLAMA_CONTEXT_LENGTH=32768` (or larger) and check with `ollama ps`. `num_ctx` cannot be passed through the OpenAI-compatible endpoint.
- **Thinking output.** Prefer an instruct (non-thinking) Qwen3 variant. `<think>` blocks are stripped before parsing, but they consume the token budget.
- **Latency.** One provider call may take up to 120 seconds; the whole run has a 150-second budget.

## Persistence and concurrency

`DailyUpdate` stores repo metadata and a new `reviewRevision` on every submission. `DsrAiReview` stores one latest result per DSR, including a hash of the evaluated revision, provider models, reviewer, timestamp and commit links; raw diffs are not persisted. Results from another revision are hidden. Reviews use a database lease, a three-minute recovery timeout and a one-minute cooldown. A revision check rejects results from a DSR edited while a review was running. Partial results can be refreshed manually.

## Files

- `validation.ts`: repository/identity/date validation and provider-output validation.
- `server/github.ts`: bounded GitHub evidence collector.
- `server/providers.ts`: Kryvo chat completions adapter (JSON output, validated).
- `server/review.ts`: authorization, caching, leases and orchestration.
- `components/dsr-ai-review.tsx`: admin controls and evidence display.
- `app/api/dsr/[dsrId]/review/route.ts`: authenticated GET and POST endpoints.

## Validation

```sh
node --experimental-strip-types --test src/features/dsr-review/tests/review.test.mjs
```

Tests mock external services and MongoDB boundaries. Live provider quality, model availability and private-repo access need configured credentials and an approved test repository.

## API references

- [GitHub commit endpoints](https://docs.github.com/en/rest/commits/commits)
