// Public holidays for 2027, fetched live from Nager.Date or HolidayExplore,
// or loaded from a hand-entered file (Taiwan). Results are cached per session.

const YEAR = 2027;
const HOLIDAYEXPLORE = new Set(['TH', 'MY', 'AE']);
// Hand-entered from official calendars: Taiwan (DGPA) and India (DoPT gazetted list for Delhi).
const LOCAL = new Set(['TW', 'IN']);

export function holidaySource(country) {
  if (HOLIDAYEXPLORE.has(country)) return 'holidayexplore';
  if (LOCAL.has(country)) return 'local';
  return 'nager';
}

function sourceUrl(country) {
  switch (holidaySource(country)) {
    case 'holidayexplore': return `https://holidayexplore.com/api/v1/holidays?country=${country}&year=${YEAR}`;
    case 'local': return `./data/holidays-${country.toLowerCase()}-${YEAR}.json`;
    default: return `https://date.nager.at/api/v3/PublicHolidays/${YEAR}/${country}`;
  }
}

// Nager lists Monday 8 Feb as "Chinese New Year"; MOM's list makes it the day off in lieu.
export function relabelSingapore(list) {
  return list.map((h) => (h.date === `${YEAR}-02-08` ? { ...h, name: 'Chinese New Year (in lieu)' } : h));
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

// A "successful" response with no holidays in it is treated as a failure, never cached:
// an empty Singapore list would silently make every leave count wrong.
function checkShape(country, raw) {
  const list = holidaySource(country) === 'holidayexplore' ? raw?.holidays : raw;
  if (!Array.isArray(list) || list.length === 0) throw new Error(`No holiday data for ${country}`);
}

async function getJson(url, fetchFn, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Holiday request failed with HTTP ${res.status}: ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Fallback: caldays.com publishes the current year for 195+ countries. When it only
// has an earlier year, each holiday is moved to the same date in 2027 and marked
// estimated (fixed-date holidays stay right; lunar and Islamic ones drift ~11 days a year).
async function fetchPreviousYear(country, fetchFn, timeoutMs) {
  const raw = await getJson(`https://caldays.com/api/holidays/${country.toLowerCase()}`, fetchFn, timeoutMs);
  if (!Array.isArray(raw?.holidays) || raw.holidays.length === 0) throw new Error(`No fallback holiday data for ${country}`);
  return raw.holidays.map(({ date, name }) => (date.startsWith(`${YEAR}-`)
    ? { date, name }
    : { date: `${YEAR}${date.slice(4)}`, name, estimated: true }));
}

export async function fetchHolidays(country, place, { fetchFn = globalThis.fetch, storage = defaultStorage(), timeoutMs = 5000, minCount = 0, fallback = true } = {}) {
  const key = `holidays:${YEAR}:${country}:${place?.id ?? 'all'}`;
  try {
    const hit = storage?.getItem(key);
    if (hit) return JSON.parse(hit);
  } catch { /* storage unavailable: fetch instead */ }

  let list;
  try {
    const raw = await getJson(sourceUrl(country), fetchFn, timeoutMs);
    checkShape(country, raw);
    list = applyFilter(country, raw, place);
    if (list.length < minCount) throw new Error(`Only ${list.length} holidays for ${country}, expected at least ${minCount}`);
  } catch (err) {
    if (!fallback) throw err;
    list = await fetchPreviousYear(country, fetchFn, timeoutMs);
  }

  try { storage?.setItem(key, JSON.stringify(list)); } catch { /* ignore */ }
  return list;
}
