import assert from 'node:assert/strict';
import test from 'node:test';
import { pickDeadlineStage } from '../deadline-stage.ts';

const now = new Date('2026-12-15T10:00:00Z');
const at = (minutes) => new Date(now.getTime() + minutes * 60_000);

test('picks the closest reminder stage before the deadline', () => {
  assert.equal(pickDeadlineStage(at(20), now), '30m');
  assert.equal(pickDeadlineStage(at(90), now), '2h');
  assert.equal(pickDeadlineStage(at(10 * 60), now), '24h');
  assert.equal(pickDeadlineStage(at(25 * 60), now), null);
});

test('flags overdue tasks for one day only', () => {
  assert.equal(pickDeadlineStage(at(-5), now), 'overdue');
  assert.equal(pickDeadlineStage(at(-25 * 60), now), null);
});
