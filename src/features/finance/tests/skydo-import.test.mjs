import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/')) return next(new URL(`../../../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return next(specifier, context);
  },
});
const { parseSkydoCsv, skydoImportUpdate } = await import('../skydo-csv.ts');

const csv = (status, outstanding) => parseSkydoCsv(`Invoice No,Client name,Invoice status,Invoice amount,Outstanding amount,Due date\nINV-1,Acme,${status},AUD 329.00,AUD ${outstanding},22 Dec 2026\n`)[0];

test('columns missing from the export do not wipe saved values', () => {
  const update = skydoImportUpdate(csv('Paid', '0.00'), false);
  assert.equal(update.outstanding, 0);
  assert.equal(update.status, 'Paid');
  assert.equal(update.dueDate, '2026-12-22');
  for (const key of ['paidDate', 'invoiceDate', 'inrReceived', 'markedPaidManually']) assert.ok(!(key in update), key);
});

test('an export that still shows it unpaid does not reopen a manually paid invoice', () => {
  const update = skydoImportUpdate(csv('Outstanding', '329.00'), true);
  assert.equal(update.amount, 329);
  assert.ok(!('outstanding' in update) && !('status' in update));
  assert.equal(skydoImportUpdate(csv('Outstanding', '329.00'), false).outstanding, 329);
});

test('Skydo takes over again once it shows the invoice paid', () => {
  const update = skydoImportUpdate(csv('Paid', '0.00'), true);
  assert.equal(update.outstanding, 0);
  assert.equal(update.markedPaidManually, false);
});
