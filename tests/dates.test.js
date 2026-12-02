import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDaysOff, listDateRanges, addDays, toISO } from '../src/dates.js';

const sg = JSON.parse(readFileSync(new URL('./fixtures/sg-2027.json', import.meta.url), 'utf8'));
const daysOff = buildDaysOff(sg, 2027);
const ranges = (o) => listDateRanges({ year: 2027, maxLeave: 15, daysOff, ...o });
const find = (rs, start) => rs.find((r) => r.start === start);

test('toISO and addDays', () => {
  assert.equal(toISO(new Date(Date.UTC(2027, 0, 5))), '2027-01-05');
  assert.equal(addDays('2027-02-27', 2), '2027-03-01');
});

test('buildDaysOff marks weekends and keeps holiday names on weekends', () => {
  assert.equal(daysOff.get('2027-01-02'), 'Weekend');
  assert.equal(daysOff.get('2027-02-06'), 'Chinese New Year');
  assert.equal(daysOff.get('2027-03-26'), 'Good Friday');
  assert.equal(daysOff.has('2027-03-29'), false);
});

test('Good Friday long weekend: 26–29 Mar needs 1 leave day', () => {
  const r = find(ranges({ month: 3, tripDays: 4 }), '2027-03-26');
  assert.equal(r.end, '2027-03-29');
  assert.equal(r.leaveDays, 1);
  assert.deepEqual(r.holidaysUsed, ['Good Friday']);
});

test('5 days from Good Friday needs 2 leave days', () => {
  assert.equal(find(ranges({ month: 3, tripDays: 5 }), '2027-03-26').leaveDays, 2);
});

test('Chinese New Year 6–8 Feb needs 0 leave days', () => {
  const r = find(ranges({ month: 2, tripDays: 3 }), '2027-02-06');
  assert.equal(r.leaveDays, 0);
  assert.deepEqual(r.holidaysUsed, ['Chinese New Year (in lieu)']); // 6–7 Feb fall on the weekend and save no leave
});

test('Hari Raya Haji weekend 15–17 May needs 0 leave days', () => {
  assert.equal(find(ranges({ month: 5, tripDays: 3 }), '2027-05-15').leaveDays, 0);
});

test('Deepavali 28–31 Oct needs 1 leave day', () => {
  assert.equal(find(ranges({ month: 10, tripDays: 4 }), '2027-10-28').leaveDays, 1);
});

test('maxLeave filters ranges', () => {
  const rs = listDateRanges({ year: 2027, month: 3, tripDays: 5, maxLeave: 2, daysOff });
  assert.ok(rs.length > 0);
  assert.ok(rs.every((r) => r.leaveDays <= 2));
});

test('no range ends in 2028', () => {
  const rs = ranges({ month: 12, tripDays: 10 });
  assert.equal(rs.map((r) => r.start).sort().at(-1), '2027-12-22');
  assert.ok(rs.every((r) => r.end <= '2027-12-31'));
});

test('any month covers the whole year', () => {
  const rs = listDateRanges({ year: 2027, month: null, tripDays: 2, maxLeave: 0, daysOff });
  const starts = rs.map((r) => r.start);
  assert.ok(starts.includes('2027-01-02'));
  assert.ok(starts.includes('2027-12-25'));
});

test('results sorted by leave then start', () => {
  const rs = ranges({ month: 3, tripDays: 5 });
  for (let i = 1; i < rs.length; i++) {
    const a = rs[i - 1], b = rs[i];
    assert.ok(a.leaveDays < b.leaveDays || (a.leaveDays === b.leaveDays && a.start < b.start));
  }
});

test('no trip starts before today', () => {
  const rs = ranges({ month: 3, tripDays: 3, today: '2027-03-20' });
  assert.ok(rs.length > 0);
  assert.ok(rs.every((r) => r.start >= '2027-03-20'));
});

test('trips may run into next year when next year is allowed', () => {
  // 1 Jan 2028 is a Saturday; 4 Jan 2028 (Tuesday) is a made-up weekday holiday.
  const both = buildDaysOff([...sg, { date: '2028-01-01', name: "New Year's Day" }, { date: '2028-01-04', name: 'Test Holiday' }], [2027, 2028]);
  const rs = listDateRanges({ year: 2027, month: 12, tripDays: 10, maxLeave: 15, daysOff: both, lastEnd: '2028-12-31' });
  const r = rs.find((x) => x.start === '2027-12-31');
  assert.equal(r.end, '2028-01-09');
  assert.equal(r.leaveDays, 5); // Fri 31 Dec, Mon 3, Wed 5, Thu 6, Fri 7 Jan
  assert.deepEqual(r.holidaysUsed, ['Test Holiday']);
});

test('buildDaysOff covers weekends of every year given', () => {
  const both = buildDaysOff([], [2027, 2028]);
  assert.equal(both.get('2028-01-01'), 'Weekend'); // Saturday
  assert.equal(both.get('2027-01-02'), 'Weekend');
});

test('a holiday on a weekend is not listed as used', () => {
  // Christmas 2027 is a Saturday with no day off in lieu.
  const r = find(ranges({ month: 12, tripDays: 3 }), '2027-12-24');
  assert.deepEqual(r.holidaysUsed, []);
});
