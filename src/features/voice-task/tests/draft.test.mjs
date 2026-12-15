import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDraft, matchPerson, matchProject, addDaysToKey } from '../draft.ts';

const people = [{ id: 'u1', fullName: 'Vishal Sharma' }, { id: 'u2', fullName: 'Vishal Kumar' }, { id: 'u3', fullName: 'Riya Singh' }];
const projects = [{ id: 'p1', name: 'ABC Store', clientName: 'ABC' }, { id: 'p2', name: 'Kryvo', clientName: '' }];
const clock = { today: '2026-12-15', nowTime: '14:30' };

test('matches a unique first name and the longest project name', () => {
  assert.equal(matchPerson('riya ke liye task banao', people)?.id, 'u3');
  assert.equal(matchPerson('vishal ke liye task', people), null);
  assert.equal(matchPerson('Vishal Kumar ke liye', people)?.id, 'u2');
  assert.equal(matchProject('abc store par login fix', projects)?.id, 'p1');
});
test('keeps only ids from the lists and adds the project name to the title', () => {
  const draft = buildDraft('Riya ko ABC Store ka login page fix karna hai', { employeeId: 'u3', projectId: 'p1', title: 'Fix login page', description: 'Fix the login page bug', dueDate: '2026-12-16', dueTime: '18:00', priority: 'high', labels: ['dev', 'x'] }, people, projects, clock);
  assert.equal(draft.employee?.id, 'u3');
  assert.equal(draft.project?.id, 'p1');
  assert.equal(draft.title, 'ABC Store: Fix login page');
  assert.equal(draft.priority, 'HIGH');
  assert.deepEqual(draft.labels, ['DEV']);
  assert.equal(draft.dueDate, '2026-12-16');
  const forged = buildDraft('task for someone', { employeeId: 'hacker', projectId: 'nope' }, people, projects, clock);
  assert.equal(forged.employee, null);
  assert.equal(forged.project, null);
  assert.ok(forged.warnings.length);
});
test('past or missing deadlines become tomorrow', () => {
  const draft = buildDraft('Riya task', { dueDate: '2026-12-15', dueTime: '10:00' }, people, projects, clock);
  assert.equal(draft.dueDate, '2026-12-16');
  assert.equal(buildDraft('Riya task', {}, people, projects, clock).dueTime, '19:00');
  assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01');
});
