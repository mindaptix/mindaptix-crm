import assert from 'node:assert/strict';
import test from 'node:test';
import { matchTaskToProject } from '../project-match.ts';

const projects = [
  { id: 'a', name: 'Acme Website', clientName: 'Acme' },
  { id: 'b', name: 'Acme Store Redesign', clientName: 'Acme Store' },
  { id: 'c', name: 'Blue Hotel SEO', clientName: 'Blue Hotel' },
  { id: 'd', name: 'X', clientName: 'AB' },
];

test('matches by client or project name, case and punctuation insensitive', () => {
  assert.equal(matchTaskToProject({ title: 'Fix header for blue-hotel', description: '' }, projects)?.id, 'c');
  assert.equal(matchTaskToProject({ title: 'Banner', description: 'Need new banner for ACME website homepage' }, projects)?.id, 'a');
});
test('prefers the longest matching name', () => {
  assert.equal(matchTaskToProject({ title: 'Acme Store checkout bug' }, projects)?.id, 'b');
});
test('requires whole words and ignores very short names', () => {
  assert.equal(matchTaskToProject({ title: 'Acmeville landing page' }, projects), null);
  assert.equal(matchTaskToProject({ title: 'AB testing for X' }, projects), null);
});
