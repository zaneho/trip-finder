import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  tripMonth, weatherComfort, scaleCounts, interestMatch, rankTrips, describeTrip, noResultsMessage, noMatchMessage,
} from '../src/score.js';

const month = (o) => ({ tmax: 25, tmin: 18, rainyDays: 5, snowDays: 0, ...o });
const year = (o) => Array.from({ length: 12 }, () => month(o));

test('weatherComfort', () => {
  assert.equal(weatherComfort({ tmax: 25, rainyDays: 5 }), 100);
  assert.equal(weatherComfort({ tmax: 33, rainyDays: 5 }), 85);
  assert.equal(weatherComfort({ tmax: 25, rainyDays: 12 }), 85);
  assert.equal(weatherComfort({ tmax: 15, rainyDays: 12 }), 70);
  assert.equal(weatherComfort({ tmax: -10, rainyDays: 20 }), 0);
});

test('tripMonth', () => {
  assert.equal(tripMonth('2027-03-29', 5), 3); // 3 days in Mar, 2 in Apr
  assert.equal(tripMonth('2027-03-30', 4), 3); // 2 and 2: tie → start month
  assert.equal(tripMonth('2027-03-31', 5), 4); // 1 day in Mar, 4 in Apr
});

test('scaleCounts: max gets 100, zero gets 0, all-zero category gives 0', () => {
  const s = scaleCounts({ a: { unesco: 0, ski: 0 }, b: { unesco: 9, ski: 0 }, c: { unesco: 3, ski: 0 } });
  assert.equal(s.b.unesco, 100);
  assert.equal(s.a.unesco, 0);
  assert.equal(s.c.ski, 0);
  assert.equal(s.c.unesco, Math.round((100 * Math.log(4)) / Math.log(10)));
});

test('snow gate: ski resorts in July score 0', () => {
  const r = interestMatch({ interests: ['snow'], scaled: { ski: 80 }, climate: month({ tmax: 25, snowDays: 0 }), destHolidaysInRange: 0 });
  assert.equal(r.parts.snow, 0);
});

test('snow passes in January', () => {
  const r = interestMatch({ interests: ['snow'], scaled: { ski: 80 }, climate: month({ tmax: -2, snowDays: 12 }), destHolidaysInRange: 0 });
  assert.equal(r.parts.snow, 80);
});

test('snow uses the ski-field weather when given', () => {
  const r = interestMatch({
    interests: ['snow'], scaled: { ski: 80 },
    climate: month({ tmax: 6.4, snowDays: 6 }), snowClimate: month({ tmax: -2.8, snowDays: 18 }), destHolidaysInRange: 0,
  });
  assert.equal(r.parts.snow, 80);
});

test('beach gate', () => {
  const cool = interestMatch({ interests: ['beaches'], scaled: { beaches: 70 }, climate: month({ tmax: 24, rainyDays: 3 }), destHolidaysInRange: 0 });
  const warm = interestMatch({ interests: ['beaches'], scaled: { beaches: 70 }, climate: month({ tmax: 31, rainyDays: 4 }), destHolidaysInRange: 0 });
  const wet = interestMatch({ interests: ['beaches'], scaled: { beaches: 70 }, climate: month({ tmax: 31, rainyDays: 10 }), destHolidaysInRange: 0 });
  assert.equal(cool.parts.beaches, 0);
  assert.equal(warm.parts.beaches, 70);
  assert.equal(wet.parts.beaches, 0);
});

test('festivals 0/60/100', () => {
  const f = (n) => interestMatch({ interests: ['festivals'], scaled: {}, climate: month(), destHolidaysInRange: n }).parts.festivals;
  assert.deepEqual([f(0), f(1), f(2), f(5)], [0, 60, 100, 100]);
});

test('equal-weight mean of interests', () => {
  const r = interestMatch({ interests: ['history', 'nature'], scaled: { unesco: 100, parks: 40 }, climate: month(), destHolidaysInRange: 0 });
  assert.equal(r.score, 70);
});

// --- rankTrips ---------------------------------------------------------------

const P = (id, country, lat, lon) => ({ id, name: id, country, lat, lon });
const kyoto = P('kyoto', 'JP', 35.01, 135.77);
const bangkok = P('bangkok', 'TH', 13.75, 100.52);
const london = P('london', 'GB', 51.51, -0.13);
const climateById = { kyoto: year(), bangkok: year({ tmax: 33 }), london: year({ tmax: 15 }) };
const countsById = {
  kyoto: { unesco: 8, parks: 3, ski: 0, beaches: 0 },
  bangkok: { unesco: 3, parks: 4, ski: 0, beaches: 0 },
  london: { unesco: 12, parks: 3, ski: 0, beaches: 0 },
};
const range = (start, end, leaveDays) => ({ start, end, leaveDays, holidaysUsed: [] });
const base = {
  places: [kyoto, bangkok, london], interests: ['history'], tripDays: 4, climateById, countsById,
  holidaysByPlace: { kyoto: [], bangkok: [], london: [] },
};

test('rankTrips drops places too far for the trip length', () => {
  const trips = rankTrips({ ...base, ranges: [range('2027-03-26', '2027-03-29', 1)] });
  assert.ok(!trips.some((t) => t.place.id === 'london'));
  assert.equal(rankTrips({ ...base, tripDays: 8, ranges: [range('2027-03-26', '2027-04-02', 4)] }).some((t) => t.place.id === 'london'), true);
});

test('rankTrips: clash costs 15 unless festivals', () => {
  const ranges = [range('2027-04-29', '2027-05-02', 2)];
  const holidaysByPlace = { ...base.holidaysByPlace, kyoto: [{ date: '2027-04-29', name: 'Showa Day' }] };
  const clean = rankTrips({ ...base, ranges }).find((t) => t.place.id === 'kyoto');
  const clash = rankTrips({ ...base, ranges, holidaysByPlace }).find((t) => t.place.id === 'kyoto');
  assert.equal(clash.interest, clean.interest - 15);
  assert.deepEqual(clash.clashes, [{ date: '2027-04-29', name: 'Showa Day' }]);
  const fest = rankTrips({ ...base, ranges, holidaysByPlace, interests: ['history', 'festivals'] }).find((t) => t.place.id === 'kyoto');
  assert.equal(fest.interest, Math.round((clean.interest + 60) / 2));
});

test('rankTrips: holidays null → holidaysUnknown, no penalty', () => {
  const ranges = [range('2027-04-29', '2027-05-02', 2)];
  const clean = rankTrips({ ...base, ranges }).find((t) => t.place.id === 'kyoto');
  const unknown = rankTrips({ ...base, ranges, holidaysByPlace: { ...base.holidaysByPlace, kyoto: null } }).find((t) => t.place.id === 'kyoto');
  assert.equal(unknown.holidaysUnknown, true);
  assert.equal(unknown.interest, clean.interest);
});

test('rankTrips: one range per place, top 5, sorted leave → interest → weather', () => {
  const many = Array.from({ length: 8 }, (_, i) => P(`p${i}`, 'TH', 13, 100));
  const climate = Object.fromEntries(many.map((p, i) => [p.id, year({ tmax: 30 + i })]));
  const counts = Object.fromEntries(many.map((p, i) => [p.id, { unesco: i % 2 ? 5 : 1, parks: 0, ski: 0, beaches: 0 }]));
  const ranges = [range('2027-03-26', '2027-03-29', 1), range('2027-03-27', '2027-03-30', 2)];
  const trips = rankTrips({ ...base, places: many, climateById: climate, countsById: counts, ranges, holidaysByPlace: {} });
  assert.equal(trips.length, 5);
  assert.equal(new Set(trips.map((t) => t.place.id)).size, 5);
  assert.ok(trips.every((t) => t.leaveDays === 1));
  for (let i = 1; i < trips.length; i++) {
    const a = trips[i - 1], b = trips[i];
    assert.ok(a.interest > b.interest || (a.interest === b.interest && a.weather >= b.weather));
  }
});

test('describeTrip explains a failed snow test', () => {
  const sapporo = { ...P('sapporo', 'JP', 43.06, 141.35) };
  const [trip] = rankTrips({
    ...base, places: [sapporo], interests: ['nature', 'snow'], tripDays: 5,
    climateById: { sapporo: year({ tmax: 26.8, snowDays: 0 }) },
    countsById: { sapporo: { unesco: 0, parks: 2, ski: 37, beaches: 1 } },
    ranges: [range('2027-07-01', '2027-07-05', 3)], holidaysByPlace: { sapporo: [] },
  });
  assert.ok(describeTrip(trip, ['nature', 'snow']).includes('Ski resorts nearby, but no snow in July'));
});

test('describeTrip warns when holidays are unknown', () => {
  const [trip] = rankTrips({ ...base, places: [kyoto], ranges: [range('2027-03-26', '2027-03-29', 1)], holidaysByPlace: { kyoto: null } });
  assert.ok(describeTrip(trip, ['history']).includes("Couldn't check local holidays for Japan"));
});

test('describeTrip shows a clash warning', () => {
  const [trip] = rankTrips({ ...base, places: [kyoto], ranges: [range('2027-04-29', '2027-05-02', 2)], holidaysByPlace: { kyoto: [{ date: '2027-04-29', name: 'Showa Day' }] } });
  assert.ok(describeTrip(trip, ['history']).includes('Overlaps local holidays: Showa Day (29 Apr)'));
});

test('noResultsMessage names the limit', () => {
  assert.equal(noResultsMessage({ year: 2027, month: 4, tripDays: 5, maxLeave: 0 }), 'No 5-day trips in April need 0 leave days. Try 1 leave day or 4 days.');
  assert.equal(noResultsMessage({ year: 2027, month: null, tripDays: 9, maxLeave: 2 }), 'No 9-day trips in 2027 need 2 leave days or fewer. Try 3 leave days or 8 days.');
});

test('noResultsMessage for trips shorter than any place allows', () => {
  assert.equal(noResultsMessage({ year: 2027, month: 4, tripDays: 2, maxLeave: 0 }), 'Every place on the list needs a trip of at least 3 days. Try 3 days.');
});

test('describeTrip says when local holidays are estimated from 2026', () => {
  const holidays = [{ date: '2027-03-28', name: 'Some Poya', estimatedFrom: 2026 }];
  const [trip] = rankTrips({ ...base, places: [kyoto], ranges: [range('2027-03-26', '2027-03-29', 1)], holidaysByPlace: { kyoto: holidays } });
  assert.equal(trip.holidaysEstimatedFrom, 2026);
  const lines = describeTrip(trip, ['history']);
  assert.ok(lines.includes('Local holidays estimated from 2026 dates'));
  assert.ok(lines.includes('Overlaps local holidays: Some Poya (28 Mar)'));
});

test('describeTrip has no estimate note for confirmed holidays', () => {
  const [trip] = rankTrips({ ...base, places: [kyoto], ranges: [range('2027-03-26', '2027-03-29', 1)] });
  assert.ok(!describeTrip(trip, ['history']).some((l) => l.includes('estimated')));
});

// --- only recommend places that match at least one interest ------------------

const snowPlaces = {
  places: [P('sapporo', 'JP', 43.06, 141.35), P('seoul', 'KR', 37.56, 126.99)],
  tripDays: 5,
  climateById: { sapporo: year({ tmax: 26.8, snowDays: 0 }), seoul: year({ tmax: 29, snowDays: 0 }) },
  countsById: { sapporo: { unesco: 0, parks: 2, ski: 37, beaches: 1 }, seoul: { unesco: 8, parks: 9, ski: 6, beaches: 15 } },
  ranges: [range('2027-08-07', '2027-08-11', 3)],
  holidaysByPlace: { sapporo: [], seoul: [] },
};

test('rankTrips drops places that match none of the interests', () => {
  assert.deepEqual(rankTrips({ ...snowPlaces, interests: ['snow'] }), []);
});

test('rankTrips keeps a place that matches at least one of several interests', () => {
  const trips = rankTrips({ ...snowPlaces, interests: ['snow', 'history'] });
  assert.deepEqual(trips.map((t) => t.place.id), ['seoul']);
});

test('noMatchMessage names the interests and month', () => {
  assert.equal(noMatchMessage({ year: 2027, interests: ['snow'], month: 8 }), 'Nothing on the list matches snow & skiing in August. Try another month or add more interests.');
  assert.equal(noMatchMessage({ year: 2027, interests: ['history', 'nature'], month: null }), 'Nothing on the list matches history & heritage or nature & hiking in 2027. Try another month or add more interests.');
});

test('messages name the chosen year', () => {
  assert.equal(noResultsMessage({ year: 2028, month: null, tripDays: 9, maxLeave: 0 }), 'No 9-day trips in 2028 need 0 leave days. Try 1 leave day or 8 days.');
  assert.ok(noMatchMessage({ year: 2028, interests: ['snow'], month: null }).includes('in 2028'));
});

test('describeTrip names the year holidays were estimated from', () => {
  const [trip] = rankTrips({ ...base, places: [kyoto], ranges: [range('2027-03-26', '2027-03-29', 1)], holidaysByPlace: { kyoto: [{ date: '2027-03-28', name: 'X', estimatedFrom: 2025 }] } });
  assert.ok(describeTrip(trip, ['history']).includes('Local holidays estimated from 2025 dates'));
});

test('noResultsMessage says when the chosen month or year has already passed', () => {
  assert.equal(noResultsMessage({ year: 2026, month: 11, tripDays: 4, maxLeave: 2, today: '2026-12-02' }), 'November 2026 has already passed. Pick a later month or next year.');
  assert.equal(noResultsMessage({ year: 2026, month: null, tripDays: 30, maxLeave: 2, today: '2026-12-31' }).startsWith('No 30-day trips'), true);
  assert.equal(noResultsMessage({ year: 2026, month: 12, tripDays: 4, maxLeave: 0, today: '2026-12-02' }), 'No 4-day trips in December need 0 leave days. Try 1 leave day or 3 days.');
});

// --- minor review fixes --------------------------------------------------------

test('estimate note only when the trip touches a year whose holidays are estimated', () => {
  const kandy = P('kandy', 'LK', 7.29, 80.64);
  const holidays = [
    { date: '2026-12-25', name: 'Christmas Day' },
    { date: '2027-01-14', name: 'Tamil Thai Pongal Day', estimatedFrom: 2026 },
  ];
  const opts = { ...base, places: [kandy], tripDays: 4, climateById: { kandy: year() }, countsById: { kandy: { unesco: 8, parks: 21, ski: 0, beaches: 15 } }, holidaysByPlace: { kandy: holidays } };
  const [inside] = rankTrips({ ...opts, ranges: [range('2026-12-10', '2026-12-13', 2)] });
  assert.equal(inside.holidaysEstimatedFrom, null);
  const [crossing] = rankTrips({ ...opts, ranges: [range('2026-12-30', '2027-01-02', 2)] });
  assert.equal(crossing.holidaysEstimatedFrom, 2026);
});

test('no-results hint never suggests a trip under 3 days', () => {
  assert.equal(noResultsMessage({ year: 2027, month: 4, tripDays: 3, maxLeave: 0 }), 'No 3-day trips in April need 0 leave days. Try 1 leave day.');
});

test('no-results hint never suggests more than 15 leave days', () => {
  assert.equal(noResultsMessage({ year: 2027, month: 4, tripDays: 21, maxLeave: 15 }), 'No 21-day trips in April need 15 leave days or fewer. Try 20 days.');
  assert.equal(noResultsMessage({ year: 2027, month: 4, tripDays: 3, maxLeave: 15 }), 'No 3-day trips in April need 15 leave days or fewer. Try another month.');
});

// --- new interests -------------------------------------------------------------

const allScaled = { unesco: 50, parks: 50, ski: 50, beaches: 50, themeparks: 80, museums: 70, hotsprings: 60, michelin: 90, gastronomy: 100, markets: 30, malls: 40, nightlife: 20, diving: 75 };

test('new interests score from their own counts', () => {
  const m = (i, climate = month()) => interestMatch({ interests: [i], scaled: allScaled, climate, destHolidaysInRange: 0 }).parts[i];
  assert.equal(m('themeparks'), 80);
  assert.equal(m('museums'), 70);
  assert.equal(m('hotsprings'), 60);
  assert.equal(m('shopping'), 40);
  assert.equal(m('nightlife'), 20);
});

test('food blends Michelin stars, food markets and City of Gastronomy status', () => {
  const food = (scaled) => interestMatch({ interests: ['food'], scaled, climate: month(), destHolidaysInRange: 0 }).parts.food;
  assert.equal(food(allScaled), Math.round((90 + 30 + 100) / 3));
  assert.equal(food({ ...allScaled, gastronomy: 0 }), Math.round((90 + 30) / 3));
});

test('diving needs warm, dry weather like beaches', () => {
  const dive = (climate) => interestMatch({ interests: ['diving'], scaled: allScaled, climate, destHolidaysInRange: 0 }).parts.diving;
  assert.equal(dive(month({ tmax: 31, rainyDays: 4 })), 75);
  assert.equal(dive(month({ tmax: 22, rainyDays: 4 })), 0);
  assert.equal(dive(month({ tmax: 31, rainyDays: 14 })), 0);
});

test('card lines for the new interests', () => {
  const counts = { unesco: 0, parks: 0, ski: 0, beaches: 0, themeparks: 3, museums: 1, hotsprings: 12, michelin: 5, gastronomy: 1, markets: 40, malls: 1, nightlife: 300, diving: 4 };
  const trip = { place: kyoto, climate: month({ tmax: 31, rainyDays: 4 }), snowClimate: month(), counts, clashes: [], holidaysUnknown: false, month: 4 };
  const lines = describeTrip(trip, ['food', 'themeparks', 'museums', 'hotsprings', 'shopping', 'nightlife', 'diving']);
  assert.ok(lines.includes('UNESCO City of Gastronomy nearby · 5 Michelin-starred restaurants within 150 km · 40 food markets and food courts within 15 km'));
  assert.ok(lines.includes('3 theme parks within 150 km'));
  assert.ok(lines.includes('1 museum within 150 km'));
  assert.ok(lines.includes('12 hot springs within 150 km'));
  assert.ok(lines.includes('1 shopping mall within 15 km'));
  assert.ok(lines.includes('300 bars, pubs and clubs within 10 km'));
  assert.ok(lines.includes('4 dive centres and sites within 50 km, warm and dry'));
});

test('card lines when the new interests find nothing or fail the weather', () => {
  const counts = { unesco: 0, parks: 0, ski: 0, beaches: 0, themeparks: 0, museums: 0, hotsprings: 0, michelin: 0, gastronomy: 0, markets: 0, malls: 0, nightlife: 0, diving: 4 };
  const trip = { place: kyoto, climate: month({ tmax: 12, rainyDays: 4 }), snowClimate: month(), counts, clashes: [], holidaysUnknown: false, month: 1 };
  const lines = describeTrip(trip, ['food', 'diving']);
  assert.ok(lines.includes('Few food listings found nearby'));
  assert.ok(lines.includes('Diving nearby, but too cool or wet in January'));
});

test('labels for the new interests in messages', () => {
  assert.equal(noMatchMessage({ year: 2027, interests: ['hotsprings', 'diving'], month: 7 }), 'Nothing on the list matches hot springs or diving & snorkelling in July. Try another month or add more interests.');
});
