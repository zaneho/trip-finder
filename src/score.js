// Scoring and ranking of (place, date range) pairs, and the words on each card.

import { SINGAPORE, distanceKm, minTripDays } from './geo.js';
import { addDays } from './dates.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CLASH_PENALTY = 15;
const TOP_N = 5;

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const shortDate = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3)}`;

function countryName(code) {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code; } catch { return code; }
}

export function tripMonth(start, tripDays) {
  const counts = new Map();
  for (let i = 0; i < tripDays; i++) {
    const m = Number(addDays(start, i).slice(5, 7));
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  const startMonth = Number(start.slice(5, 7));
  let best = startMonth;
  for (const [m, n] of counts) if (n > counts.get(best)) best = m;
  return best;
}

export function weatherComfort(c) {
  const outside = c.tmax < 18 ? 18 - c.tmax : c.tmax > 30 ? c.tmax - 30 : 0;
  return Math.round(Math.max(0, 100 - 5 * outside - 5 * Math.max(0, c.rainyDays - 9)));
}

export function scaleCounts(countsById) {
  const keys = [...new Set(Object.values(countsById).flatMap(Object.keys))];
  const max = Object.fromEntries(keys.map((k) => [k, Math.max(0, ...Object.values(countsById).map((c) => c[k] ?? 0))]));
  return Object.fromEntries(Object.entries(countsById).map(([id, c]) => [id, Object.fromEntries(keys.map((k) => [
    k, max[k] === 0 ? 0 : Math.round((100 * Math.log(1 + (c[k] ?? 0))) / Math.log(1 + max[k])),
  ]))]));
}

const passesSnow = (c) => c.tmax <= 5 && c.snowDays >= 1;
const passesBeach = (c) => c.tmax >= 26 && c.rainyDays < 10;

export function interestMatch({ interests, scaled, climate, snowClimate = climate, destHolidaysInRange }) {
  const parts = {};
  for (const i of interests) {
    if (i === 'history') parts.history = scaled.unesco ?? 0;
    else if (i === 'nature') parts.nature = scaled.parks ?? 0;
    else if (i === 'snow') parts.snow = passesSnow(snowClimate) ? scaled.ski ?? 0 : 0;
    else if (i === 'beaches') parts.beaches = passesBeach(climate) ? scaled.beaches ?? 0 : 0;
    else if (i === 'festivals') parts.festivals = destHolidaysInRange === 0 ? 0 : destHolidaysInRange === 1 ? 60 : 100;
    else if (i === 'food') parts.food = Math.round(((scaled.michelin ?? 0) + (scaled.markets ?? 0) + ((scaled.gastronomy ?? 0) > 0 ? 100 : 0)) / 3);
    else if (i === 'themeparks') parts.themeparks = scaled.themeparks ?? 0;
    else if (i === 'museums') parts.museums = scaled.museums ?? 0;
    else if (i === 'hotsprings') parts.hotsprings = scaled.hotsprings ?? 0;
    else if (i === 'shopping') parts.shopping = scaled.malls ?? 0;
    else if (i === 'nightlife') parts.nightlife = scaled.nightlife ?? 0;
    else if (i === 'diving') parts.diving = passesBeach(climate) ? scaled.diving ?? 0 : 0;
  }
  const values = Object.values(parts);
  const score = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0;
  return { score, parts };
}

export function rankTrips({ places, ranges, interests, tripDays, climateById, countsById, holidaysByPlace }) {
  const scaledById = scaleCounts(countsById);
  const festivals = interests.includes('festivals');
  const candidates = [];
  for (const place of places) {
    if (minTripDays(distanceKm(SINGAPORE, place)) > tripDays) continue;
    const holidays = holidaysByPlace[place.id];
    const holidaysUnknown = holidays == null;
    // Which calendar years of this place's holidays are estimates, and from which year.
    const estimatedYears = new Map();
    for (const h of holidaysUnknown ? [] : holidays) if (h.estimatedFrom) estimatedYears.set(h.date.slice(0, 4), h.estimatedFrom);
    for (const r of ranges) {
      // Only note an estimate when the trip falls in (or runs into) an estimated year.
      const holidaysEstimatedFrom = estimatedYears.get(r.start.slice(0, 4)) ?? estimatedYears.get(r.end.slice(0, 4)) ?? null;
      const m = tripMonth(r.start, tripDays) - 1;
      const climate = climateById[place.id][m];
      const snowClimate = climateById[`${place.id}@ski`]?.[m] ?? climate;
      const clashes = holidaysUnknown ? [] : holidays.filter((h) => h.date >= r.start && h.date <= r.end);
      const match = interestMatch({ interests, scaled: scaledById[place.id], climate, snowClimate, destHolidaysInRange: clashes.length });
      const interest = festivals || clashes.length === 0 ? match.score : Math.max(0, match.score - CLASH_PENALTY);
      candidates.push({
        place, ...r, interest, matchScore: match.score, parts: match.parts, weather: weatherComfort(climate),
        clashes, holidaysUnknown, holidaysEstimatedFrom, climate, snowClimate, counts: countsById[place.id], month: m + 1,
      });
    }
  }
  candidates.sort((a, b) => a.leaveDays - b.leaveDays || b.interest - a.interest || b.weather - a.weather
    || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const seen = new Set();
  const top = [];
  for (const t of candidates) {
    // Only recommend places that match at least one chosen interest.
    // Uses the score before any holiday-clash penalty, so a clash lowers a match but never hides it.
    if (t.matchScore === 0) continue;
    if (seen.has(t.place.id)) continue;
    seen.add(t.place.id);
    top.push(t);
    if (top.length === TOP_N) break;
  }
  return top;
}

export function describeTrip(trip, interests) {
  const { climate: c, snowClimate: s, counts, clashes } = trip;
  const monthName = MONTHS[trip.month - 1];
  const lines = [`${Math.round(c.tmax)}° high, ${Math.round(c.tmin)}° low · ${plural(Math.round(c.rainyDays), 'rainy day')} in ${monthName}`];
  if (interests.includes('history')) lines.push(`${plural(counts.unesco, 'UNESCO site')} within 150 km`);
  if (interests.includes('nature')) lines.push(`${plural(counts.parks, 'national park')} within 150 km`);
  if (interests.includes('snow')) {
    if (counts.ski === 0) lines.push('No ski resorts within 150 km');
    else if (passesSnow(s)) lines.push(`${plural(counts.ski, 'ski resort')} nearby · ${plural(Math.round(s.snowDays), 'snow day')} in ${monthName}${trip.place.skiPoint ? ` at ${trip.place.skiPoint.name}` : ''}`);
    else lines.push(`Ski resorts nearby, but no snow in ${monthName}`);
  }
  if (interests.includes('beaches')) {
    if (counts.beaches === 0) lines.push('No beaches listed within 150 km');
    else if (passesBeach(c)) lines.push(`${plural(counts.beaches, 'beach', 'beaches')} within 150 km, warm and dry`);
    else lines.push(`Beaches nearby, but too cool or wet in ${monthName}`);
  }
  if (interests.includes('food')) {
    const bits = [
      counts.gastronomy ? 'UNESCO City of Gastronomy nearby' : '',
      counts.michelin ? `${plural(counts.michelin, 'Michelin-starred restaurant')} within 150 km` : '',
      counts.markets ? `${plural(counts.markets, 'food market and food court', 'food markets and food courts')} within 15 km` : '',
    ].filter(Boolean);
    lines.push(bits.length ? bits.join(' · ') : 'Few food listings found nearby');
  }
  if (interests.includes('themeparks')) lines.push(`${plural(counts.themeparks ?? 0, 'theme park')} within 150 km`);
  if (interests.includes('museums')) lines.push(`${plural(counts.museums ?? 0, 'museum')} within 150 km`);
  if (interests.includes('hotsprings')) lines.push(`${plural(counts.hotsprings ?? 0, 'hot spring')} within 150 km`);
  if (interests.includes('shopping')) lines.push(`${plural(counts.malls ?? 0, 'shopping mall')} within 15 km`);
  if (interests.includes('nightlife')) lines.push(`${plural(counts.nightlife ?? 0, 'bar, pub or club', 'bars, pubs and clubs')} within 10 km`);
  if (interests.includes('diving')) {
    if (!counts.diving) lines.push('No dive centres listed within 50 km');
    else if (passesBeach(c)) lines.push(`${plural(counts.diving, 'dive centre or site', 'dive centres and sites')} within 50 km, warm and dry`);
    else lines.push(`Diving nearby, but too cool or wet in ${monthName}`);
  }
  const list = clashes.map((h) => `${h.name} (${shortDate(h.date)})`).join(', ');
  if (trip.holidaysUnknown) lines.push(`Couldn't check local holidays for ${countryName(trip.place.country)}`);
  else if (interests.includes('festivals')) lines.push(clashes.length ? `Local holidays: ${list}` : 'No local holidays during these dates');
  else if (clashes.length) lines.push(`Overlaps local holidays: ${list}`);
  if (trip.holidaysEstimatedFrom) lines.push(`Local holidays estimated from ${trip.holidaysEstimatedFrom} dates`);
  return lines;
}

const INTEREST_LABEL = {
  beaches: 'beaches', snow: 'snow & skiing', history: 'history & heritage', nature: 'nature & hiking', festivals: 'festivals',
  food: 'food', themeparks: 'theme parks', museums: 'museums & art', hotsprings: 'hot springs', shopping: 'shopping',
  nightlife: 'nightlife', diving: 'diving & snorkelling',
};

export function noMatchMessage({ year, interests, month }) {
  const when = month == null ? String(year) : MONTHS[month - 1];
  const what = interests.map((i) => INTEREST_LABEL[i] ?? i).join(' or ');
  return `Nothing on the list matches ${what} in ${when}. Try another month or add more interests.`;
}

export function noResultsMessage({ year, month, tripDays, maxLeave, today = null }) {
  if (today && month != null) {
    const lastDay = addDays(`${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}-01`, -1);
    if (lastDay < today) return `${MONTHS[month - 1]} ${year} has already passed. Pick a later month or next year.`;
  }
  if (tripDays < 3) return 'Every place on the list needs a trip of at least 3 days. Try 3 days.';
  const when = month == null ? String(year) : MONTHS[month - 1];
  const need = maxLeave === 0 ? '0 leave days' : `${plural(maxLeave, 'leave day')} or fewer`;
  // Only suggest changes the form allows and that can help (max 15 leave days; trips of 3+ days).
  const tries = [];
  if (maxLeave < 15) tries.push(plural(maxLeave + 1, 'leave day'));
  if (tripDays - 1 >= 3) tries.push(`${tripDays - 1} days`);
  const suggestion = tries.length ? tries.join(' or ') : 'another month';
  return `No ${tripDays}-day trips in ${when} need ${need}. Try ${suggestion}.`;
}
