import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flightHours, flightLine, utcOffsetMinutes, timeDifferenceLine } from '../src/travel.js';

test('flight time estimate from distance (nearest half hour)', () => {
  assert.equal(flightHours(300), 1);      // Kuala Lumpur
  assert.equal(flightHours(1430), 2.5);   // Bangkok
  assert.equal(flightHours(5300), 7);     // Tokyo
  assert.equal(flightHours(10880), 14);   // London
});

test('flight line', () => {
  assert.equal(flightLine(5300), 'About 7 h flight');
  assert.equal(flightLine(1430), 'About 2.5 h flight');
});

test('UTC offsets, including half-hour zones and daylight saving', () => {
  assert.equal(utcOffsetMinutes('Asia/Singapore', '2027-01-15'), 480);
  assert.equal(utcOffsetMinutes('Asia/Kathmandu', '2027-01-15'), 345);
  assert.equal(utcOffsetMinutes('Australia/Sydney', '2027-01-15'), 660); // summer time
  assert.equal(utcOffsetMinutes('Australia/Sydney', '2027-07-15'), 600);
  assert.equal(utcOffsetMinutes('Europe/London', '2027-01-15'), 0);
});

test('time difference from Singapore on the trip date', () => {
  assert.equal(timeDifferenceLine('Asia/Kuala_Lumpur', '2027-03-26'), 'Same time as Singapore');
  assert.equal(timeDifferenceLine('Asia/Tokyo', '2027-03-26'), '1 h ahead of Singapore');
  assert.equal(timeDifferenceLine('Australia/Sydney', '2027-01-15'), '3 h ahead of Singapore');
  assert.equal(timeDifferenceLine('Australia/Sydney', '2027-07-15'), '2 h ahead of Singapore');
  assert.equal(timeDifferenceLine('Asia/Kathmandu', '2027-03-26'), '2 h 15 min behind Singapore');
  assert.equal(timeDifferenceLine('Europe/London', '2027-07-15'), '7 h behind Singapore');
  assert.equal(timeDifferenceLine(undefined, '2027-07-15'), null);
});

test('every place has a valid time zone', async () => {
  const { readFileSync } = await import('node:fs');
  const places = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url), 'utf8'));
  for (const p of places) {
    assert.ok(p.tz, `${p.id} has no tz`);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: p.tz }), p.id);
  }
  assert.equal(timeDifferenceLine(places.find((p) => p.id === 'bali').tz, '2027-03-01'), 'Same time as Singapore');
  assert.equal(timeDifferenceLine(places.find((p) => p.id === 'yogyakarta').tz, '2027-03-01'), '1 h behind Singapore');
});

test('an unsupported or unknown time zone gives no line instead of throwing', () => {
  assert.equal(timeDifferenceLine('Not/A_Zone', '2027-03-26'), null);
});
