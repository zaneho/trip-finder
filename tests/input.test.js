import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSearch } from '../src/input.js';

const ok = { interests: ['history'], year: '2027', month: '3', tripDays: '5', maxLeave: '2' };

test('parses a valid form', () => {
  assert.deepEqual(parseSearch(ok), { interests: ['history'], year: 2027, month: 3, tripDays: 5, maxLeave: 2 });
});

test('"Any month" becomes null', () => {
  assert.equal(parseSearch({ ...ok, month: '' }).month, null);
});

test('a blank Max leave is an error, not 0', () => {
  assert.equal(parseSearch({ ...ok, maxLeave: '' }).error, 'Max leave must be 0 to 15 days.');
  assert.equal(parseSearch({ ...ok, maxLeave: '  ' }).error, 'Max leave must be 0 to 15 days.');
});

test('a blank Trip length is an error', () => {
  assert.equal(parseSearch({ ...ok, tripDays: '' }).error, 'Trip length must be 2 to 21 days.');
});

test('0 leave is allowed', () => {
  assert.equal(parseSearch({ ...ok, maxLeave: '0' }).maxLeave, 0);
});

test('no interests is an error', () => {
  assert.equal(parseSearch({ ...ok, interests: [] }).error, 'Pick at least one interest.');
});

test('out-of-range and fractional values are errors', () => {
  assert.ok(parseSearch({ ...ok, tripDays: '22' }).error);
  assert.ok(parseSearch({ ...ok, maxLeave: '1.5' }).error);
});
