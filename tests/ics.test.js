import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, icsFileName, escapeText } from '../src/ics.js';

const trip = {
  place: { id: 'sydney', name: 'Sydney' }, country: 'Australia',
  start: '2027-05-15', end: '2027-05-23', leaveDays: 3, holidaysUsed: ['Hari Raya Haji', 'Vesak Day'],
};
const NOW = '2026-12-02T10:00:00Z';

test('an all-day event from the first day to the day after the last', () => {
  const ics = buildIcs(trip, { now: NOW });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(ics.includes('\r\nDTSTART;VALUE=DATE:20270515\r\n'));
  assert.ok(ics.includes('\r\nDTEND;VALUE=DATE:20270524\r\n'));
  assert.ok(ics.includes('\r\nSUMMARY:Trip to Sydney\\, Australia\r\n'));
  assert.ok(ics.includes('\r\nDTSTAMP:20261202T100000Z\r\n'));
  assert.ok(ics.includes('\r\nUID:trip-sydney-20270515@trip-finder\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

test('description says how much leave to apply for and which holidays it uses', () => {
  const ics = buildIcs(trip, { now: NOW });
  assert.ok(ics.replace(/\r\n /g, '').includes('DESCRIPTION:Apply for 3 days of annual leave. Uses Hari Raya Haji\\, Vesak Day.'));
});

test('a reminder 8 weeks before to apply for leave', () => {
  const ics = buildIcs(trip, { now: NOW });
  assert.ok(ics.includes('BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-P56D\r\n'));
  assert.ok(ics.includes('DESCRIPTION:Apply for leave for your Sydney trip'));
});

test('no leave needed: no reminder, different wording', () => {
  const ics = buildIcs({ ...trip, leaveDays: 0, holidaysUsed: [] }, { now: NOW });
  assert.ok(!ics.includes('VALARM'));
  assert.ok(ics.includes('DESCRIPTION:No annual leave needed.'));
});

test('lines are folded at 75 octets', () => {
  const long = { ...trip, holidaysUsed: Array(10).fill('A very long public holiday name') };
  for (const line of buildIcs(long, { now: NOW }).split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});

test('text escaping', () => {
  assert.equal(escapeText('a, b; c\\d\ne'), 'a\\, b\\; c\\\\d\\ne');
});

test('file name', () => {
  assert.equal(icsFileName(trip), 'trip-sydney-2027-05-15.ics');
});
