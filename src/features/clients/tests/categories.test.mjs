import test from 'node:test';
import assert from 'node:assert/strict';
import { partnerNames, projectCategories, referralKind } from '../categories.ts';

test('project names map to work types', () => {
  assert.deepEqual(projectCategories('SEO + website'), ['SEO', 'Website']);
  assert.deepEqual(projectCategories('Web CRM / ERP + Mobile app'), ['App / Software', 'Website']);
  assert.deepEqual(projectCategories('Google Ads'), ['Marketing & Ads']);
  assert.deepEqual(projectCategories('Figma design'), ['Design & Content']);
  assert.deepEqual(projectCategories('ORM'), ['SEO']);
  assert.deepEqual(projectCategories('Unknown'), ['Other']);
});

test('referral splits into direct and partner', () => {
  assert.equal(referralKind('Direct (Upwork)'), 'Direct');
  assert.equal(referralKind('Via SEO Discovery'), 'Partner');
  assert.equal(referralKind(''), '');
  assert.deepEqual(partnerNames('Via SEO Discovery, Direct'), ['SEO Discovery']);
});
