// Public holidays for any year, fetched live from Nager.Date or HolidayExplore,
// or loaded from a hand-entered file for that year (Taiwan, India). If none of those
// has the year, caldays.com's latest year is used as a guide. Cached per session.

const thisYear = () => new Date().getUTCFullYear();
const HOLIDAYEXPLORE = new Set(['TH', 'MY', 'AE']);
// Hand-entered from official calendars: Taiwan (DGPA) and India (DoPT gazetted list for Delhi).
const LOCAL = new Set(['TW', 'IN']);

export function holidaySource(country) {
  if (HOLIDAYEXPLORE.has(country)) return 'holidayexplore';
  if (LOCAL.has(country)) return 'local';
  return 'nager';
}

function sourceUrl(country, year) {
  switch (holidaySource(country)) {
    case 'holidayexplore': return `https://holidayexplore.com/api/v1/holidays?country=${country}&year=${year}`;
    case 'local': return `./data/holidays-${country.toLowerCase()}-${year}.json`;
    default: return `https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`;
  }
}

// Nager lists Monday 8 Feb 2027 as "Chinese New Year"; MOM's list makes it the day off in lieu.
export function relabelSingapore(list) {
  return list.map((h) => (h.date === '2027-02-08' ? { ...h, name: 'Chinese New Year (in lieu)' } : h));
}

export function filterNager(raw, place) {
  return raw
    .filter((h) => h.types?.includes('Public'))
    .filter((h) => h.global || (place?.region && h.counties?.includes(place.region)))
    .map(({ date, name }) => ({ date, name }));
}

// "Hari Raya Haji (Tentative)" and "Hari Raya Haji" are the same holiday.
const baseName = (name) => name.replace(/\s*[(-]?\s*-?\s*Tentative\s*\)?/i, '').trim();

export function filterHolidayExplore(raw, place) {
  const list = (raw.holidays ?? []).map(({ date, name }) => ({ date, name }));
  if (place?.country === 'TH' || !place?.holidayAllow) return list;
  const allow = new Set(place.holidayAllow.map(baseName));
  return list.filter((h) => allow.has(baseName(h.name)));
}

function applyFilter(country, raw, place) {
  switch (holidaySource(country)) {
    case 'holidayexplore': return filterHolidayExplore(raw, place);
    case 'local': return raw.map(({ date, name }) => ({ date, name }));
    default: return filterNager(raw, place);
  }
}

function defaultStorage() {
  try { return globalThis.sessionStorage ?? null; } catch { return null; }
}

// "No data" (the source doesn't cover this country or year) is different from an
// outage (timeout, network error, 5xx). Only "no data" may fall back to estimates;
// an outage is reported as "Couldn't check" so real holidays aren't silently replaced.
function noData(message) {
  const err = new Error(message);
  err.noData = true;
  return err;
}

// A "successful" response with no holidays in it is treated as a failure, never cached:
// an empty Singapore list would silently make every leave count wrong.
function checkShape(country, raw) {
  const list = holidaySource(country) === 'holidayexplore' ? raw?.holidays : raw;
  if (!Array.isArray(list) || list.length === 0) throw noData(`No holiday data for ${country}`);
}

async function getJson(url, fetchFn, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { signal: controller.signal });
    if (res.status === 204) return null; // Nager: country not covered
    if (res.status === 404) throw noData(`No holiday data at ${url}`);
    if (!res.ok) throw new Error(`Holiday request failed with HTTP ${res.status}: ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Fallback: caldays.com publishes the current year for 195+ countries. When it has a
// different year, each holiday is moved to the same date in the requested year and
// marked with the year it came from (fixed-date holidays stay right; lunar and
// Islamic ones drift about 11 days a year).
async function fetchPreviousYear(country, year, fetchFn, timeoutMs) {
  const raw = await getJson(`https://caldays.com/api/holidays/${country.toLowerCase()}`, fetchFn, timeoutMs);
  if (!Array.isArray(raw?.holidays) || raw.holidays.length === 0) throw new Error(`No fallback holiday data for ${country}`);
  return raw.holidays
    .filter(({ date }) => !date.endsWith('-02-29') || isLeap(year))
    .map(({ date, name }) => (date.startsWith(`${year}-`)
      ? { date, name }
      : { date: `${year}${date.slice(4)}`, name, estimatedFrom: Number(date.slice(0, 4)) }));
}

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export async function fetchHolidays(country, place, { year = thisYear(), fetchFn = globalThis.fetch, storage = defaultStorage(), timeoutMs = 5000, minCount = 0, fallback = true } = {}) {
  const key = `holidays:v2:${year}:${country}:${place?.id ?? 'all'}`;
  try {
    const hit = storage?.getItem(key);
    if (hit) return JSON.parse(hit);
  } catch { /* storage unavailable: fetch instead */ }

  let list;
  try {
    const raw = await getJson(sourceUrl(country, year), fetchFn, timeoutMs);
    checkShape(country, raw);
    list = applyFilter(country, raw, place);
    // A filter (e.g. a Malaysia allow-list) that removes everything means its names no
    // longer match the source, which is "no data", not "no holidays".
    if (list.length === 0) throw noData(`Holiday filter for ${place?.id ?? country} matched nothing`);
    if (list.length < minCount) {
      const err = new Error(`Only ${list.length} holidays for ${country}, expected at least ${minCount}`);
      err.code = 'INCOMPLETE';
      throw err;
    }
  } catch (err) {
    if (!fallback || !err.noData) throw err;
    // Estimates are not cached, so the next search asks the real source again.
    return fetchPreviousYear(country, year, fetchFn, timeoutMs);
  }

  try { storage?.setItem(key, JSON.stringify(list)); } catch { /* ignore */ }
  return list;
}
