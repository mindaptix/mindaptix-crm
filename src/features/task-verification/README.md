# Kryvo task verification

When an employee moves a task to COMPLETED (dashboard action or `PATCH /api/v1/tasks/:id/status`), the CRM stores their completion note and proof links, sets `aiVerification.status = PENDING`, and verifies the task after the response is sent (`next/server` `after`). Employees never wait on it.

## What is checked
- **Code (label DEV, or inferred from text):** commits on the employee's linked repos (repos named in the task, their recent DSRs, their assigned projects) between 12 h before task creation and 2 h after completion, on the default branch plus up to 8 other branches. Diffs of the newest 10 commits go to Kryvo so it can spot placeholder code.
- **Design/content:** needs an attachment or proof link.
- **SEO/marketing:** proof links are opened (public https only, no private IPs, 3 redirects, 400 KB) and their title, description and text go to Kryvo.
- **Red flags computed by the CRM:** completed within 15 min of creation, no/vague note ("done"), no commits, no proof, unreachable links.

The final status is the stricter of Kryvo's verdict and the rules (`rules.ts`), so the AI cannot clear a red flag. If Kryvo is unreachable the result is NEEDS_REVIEW (or SUSPICIOUS from rules) and says Kryvo was unavailable. Results are advisory; the Super Admin still accepts or rejects.

## Where it shows
- Task cards (Super Admin / manager): badge, score, flags, commits, links, **Re-check** button (Super Admin).
- CEO dashboard: "Work verification" panel and an alert for suspicious tasks awaiting closure. Suspicious results also notify Super Admins.

## Configuration
Settings → Kryvo AI → Task Verification (Super Admin): on/off, URL, model, optional API key (encrypted at rest). Env fallbacks: `KRYVO_API_URL`, `KRYVO_MODEL`, `KRYVO_API_KEY`. No key is sent when none is configured. `GITHUB_TOKEN` is needed for private repositories. Routes use `maxDuration = 180`.

## Tests
`node --experimental-strip-types --test src/features/task-verification/tests/rules.test.mjs`
