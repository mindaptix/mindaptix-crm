import assert from 'node:assert/strict';
import test from 'node:test';
import * as rules from '../rules.ts';

const created = new Date('2026-12-09T05:00:00Z');
const base = { kinds: ['CODE'], createdAt: created, completedAt: new Date('2026-12-09T09:00:00Z'), completionNote: 'Added Razorpay webhook handler and tests for failed payments', hasAttachments: false, proofUrlCount: 0, repositoriesChecked: 1, commitCount: 3, urlsChecked: [] };

test('work kinds come from labels, else from task text', () => {
  assert.deepEqual(rules.workKinds(['DEV', 'SEO'], ''), ['CODE', 'SEO']);
  assert.deepEqual(rules.workKinds([], 'Fix login API bug'), ['CODE']);
  assert.deepEqual(rules.workKinds([], 'Update meta description on home page'), ['SEO']);
  assert.deepEqual(rules.workKinds([], 'Call the client'), ['OTHER']);
});

test('clean code completion has no flags and is verified by rules', () => {
  const flags = rules.ruleFlags(base);
  assert.deepEqual(flags, []);
  assert.equal(rules.ruleVerdict(flags), 'VERIFIED');
});

test('quick completion with a vague note and no commits is suspicious', () => {
  const flags = rules.ruleFlags({ ...base, completedAt: new Date(created.getTime() + 4 * 60_000), completionNote: 'done', commitCount: 0 });
  assert.deepEqual(flags.map((f) => f.code).sort(), ['NO_COMMITS', 'QUICK_COMPLETION', 'VAGUE_UPDATE']);
  assert.equal(rules.ruleVerdict(flags), 'SUSPICIOUS');
});

test('design task without proof and broken links are flagged', () => {
  const flags = rules.ruleFlags({ ...base, kinds: ['DESIGN'], hasAttachments: false, proofUrlCount: 1, urlsChecked: [{ ok: false }] });
  assert.ok(flags.some((f) => f.code === 'URL_UNREACHABLE'));
  const noProof = rules.ruleFlags({ ...base, kinds: ['DESIGN'] });
  assert.ok(noProof.some((f) => f.code === 'NO_PROOF'));
  assert.equal(rules.ruleVerdict(noProof), 'NEEDS_REVIEW');
});

test('Kryvo output is parsed strictly, including fenced and <think> wrapped JSON', () => {
  const ok = rules.parseAiAssessment('<think>hmm</think>```json\n{"status":"needs review","score":55.4,"summary":"Partial match.","findings":["Only UI changed"]}\n```');
  assert.deepEqual(ok, { status: 'NEEDS_REVIEW', score: 55, summary: 'Partial match.', findings: ['Only UI changed'] });
  assert.throws(() => rules.parseAiAssessment('{"status":"great","score":90,"summary":"x"}'));
  assert.throws(() => rules.parseAiAssessment('{"status":"VERIFIED","score":120,"summary":"x"}'));
  assert.throws(() => rules.parseAiAssessment('no json here'));
});

test('a confident AI cannot clear rule red flags, and no AI never yields verified', () => {
  const ai = { status: 'VERIFIED', score: 95, summary: 'ok', findings: [] };
  const severe = [{ code: 'NO_COMMITS', severity: 'severe', message: '' }, { code: 'VAGUE_UPDATE', severity: 'warn', message: '' }];
  assert.equal(rules.finalVerdict(ai, severe), 'SUSPICIOUS');
  assert.equal(rules.finalVerdict(ai, []), 'VERIFIED');
  assert.equal(rules.finalVerdict(null, []), 'NEEDS_REVIEW');
  assert.equal(rules.finalVerdict({ ...ai, status: 'SUSPICIOUS' }, []), 'SUSPICIOUS');
});

test('proof URLs keep https links only', () => {
  assert.deepEqual(rules.normalizeProofUrls('https://a.com/x, http://b.com ftp://c https://u:p@d.com https://a.com/x'), ['https://a.com/x']);
});
