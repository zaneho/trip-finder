import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, pickSurprise, hasUpcoming } from '../src/surprise.js';
import { parseSearch } from '../src/input.js';

const KNOWN = ['beaches', 'snow', 'history', 'nature', 'festivals'];

test('every preset is a valid search', () => {
  assert.ok(PRESETS.length >= 8);
  for (const p of PRESETS) {
    assert.ok(p.label, 'has a label');
    assert.ok(p.interests.every((i) => KNOWN.includes(i)), `${p.label}: known interests`);
    const parsed = parseSearch({ interests: p.interests, year: '2027', month: String(p.month), tripDays: String(p.tripDays), maxLeave: String(p.maxLeave) });
    assert.equal(parsed.error, undefined, `${p.label}: ${parsed.error}`);
    assert.ok(p.tripDays >= 3, `${p.label}: at least 3 days`);
    assert.ok(p.month >= 1 && p.month <= 12);
  }
});

test('picks a preset using the random source', () => {
  assert.equal(pickSurprise({ random: () => 0, year: 2027, today: '2026-12-02' }), PRESETS[0]);
});

test('never repeats the previous pick', () => {
  const first = pickSurprise({ random: () => 0, year: 2027, today: '2026-12-02' });
  const next = pickSurprise({ random: () => 0, previous: first, year: 2027, today: '2026-12-02' });
  assert.notEqual(next, first);
});

test('skips months that have already passed this year', () => {
  for (let i = 0; i < 50; i++) {
    const p = pickSurprise({ random: Math.random, year: 2027, today: '2027-06-15' });
    assert.ok(p.month >= 6, `${p.label} is in month ${p.month}`);
  }
});

test('any month is fine for a future year', () => {
  const months = new Set(Array.from({ length: 200 }, () => pickSurprise({ random: Math.random, year: 2028, today: '2027-06-15' }).month));
  assert.ok(months.has(1) || months.has(2));
});

test('falls back to any preset if every month has passed', () => {
  assert.ok(pickSurprise({ random: () => 0.5, year: 2027, today: '2027-12-31' }));
});

test('this month only counts if there is still room for a trip', () => {
  for (let i = 0; i < 50; i++) {
    assert.notEqual(pickSurprise({ random: Math.random, year: 2027, today: '2027-06-26' }).month, 6);
  }
  const months = new Set(Array.from({ length: 200 }, () => pickSurprise({ random: Math.random, year: 2027, today: '2027-06-10' }).month));
  assert.ok(months.has(6), 'mid-June can still pick June');
});

test('late December: nothing left this year, so the app should move to next year', () => {
  assert.equal(hasUpcoming({ year: 2027, today: '2027-12-28' }), false);
  assert.equal(hasUpcoming({ year: 2028, today: '2027-12-28' }), true);
  assert.equal(hasUpcoming({ year: 2027, today: '2027-06-10' }), true);
});
