// Safety warnings for trip cards. Warnings only: nothing here changes the ranking.
// - UK government travel advice (FCDO, gov.uk content API): crime, terrorism, unrest, war.
// - GDACS (UN/EU Global Disaster Alert and Coordination System): recent Orange/Red alerts
//   for earthquakes, cyclones, floods, volcanoes and wildfires.
// Both describe the situation now, not on the trip's dates, and the cards say so.

import { distanceKm } from './geo.js';
import { addDays } from './dates.js';

const FCDO_SLUG = {
  TH: 'thailand', MY: 'malaysia', ID: 'indonesia', VN: 'vietnam', KH: 'cambodia', PH: 'philippines',
  LA: 'laos', JP: 'japan', KR: 'south-korea', TW: 'taiwan', HK: 'hong-kong', CN: 'china', IN: 'india',
  NP: 'nepal', LK: 'sri-lanka', MV: 'maldives', AU: 'australia', AE: 'united-arab-emirates',
  NZ: 'new-zealand', FR: 'france', IT: 'italy', ES: 'spain', CH: 'switzerland', TR: 'turkey',
};

// Most serious first.
const ADVICE = [
  ['avoid_all_travel_to_whole_country', (c) => `UK advises against all travel to ${c}`],
  ['avoid_all_but_essential_travel_to_whole_country', (c) => `UK advises against all but essential travel to ${c}`],
  ['avoid_all_travel_to_parts', (c) => `UK advises against all travel to parts of ${c}`],
  ['avoid_all_but_essential_travel_to_parts', (c) => `UK advises against all but essential travel to parts of ${c}`],
];

const EVENT_TYPES = { EQ: 'Earthquake', TC: 'Cyclone', FL: 'Flood', VO: 'Volcano', WF: 'Wildfire' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DISASTER_DAYS = 30;

export const fcdoSlug = (country) => FCDO_SLUG[country] ?? null;

export function adviceLines(statuses, countryName) {
  return ADVICE.filter(([code]) => statuses.includes(code)).map(([, line]) => line(countryName));
}

function defaultStorage() {
  try { return globalThis.sessionStorage ?? null; } catch { return null; }
}

async function getJson(url, fetchFn, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Request failed with HTTP ${res.status}: ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function cached(key, storage, load) {
  try {
    const hit = storage?.getItem(key);
    if (hit) return JSON.parse(hit);
  } catch { /* storage unavailable */ }
  const value = await load();
  try { storage?.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  return value;
}

export async function fetchAdvice(country, { fetchFn = globalThis.fetch, storage = defaultStorage(), timeoutMs = 5000 } = {}) {
  const slug = fcdoSlug(country);
  if (!slug) return null;
  return cached(`fcdo:v1:${slug}`, storage, async () => {
    const j = await getJson(`https://www.gov.uk/api/content/foreign-travel-advice/${slug}`, fetchFn, timeoutMs);
    return {
      statuses: Array.isArray(j?.details?.alert_status) ? j.details.alert_status : [],
      updated: (j?.public_updated_at ?? '').slice(0, 10),
      url: `https://www.gov.uk/foreign-travel-advice/${slug}`,
    };
  });
}

export function gdacsUrl(today) {
  const from = addDays(today, -DISASTER_DAYS);
  return 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH'
    + `?eventlist=${Object.keys(EVENT_TYPES).join(';')}&alertlevel=Orange;Red&fromdate=${from}&todate=${today}`;
}

// Links from the live feed become hrefs, so only keep https links to gdacs.org.
function gdacsLink(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && (u.hostname === 'gdacs.org' || u.hostname.endsWith('.gdacs.org')) ? u.href : null;
  } catch {
    return null;
  }
}

export function parseDisasters(geojson) {
  const features = Array.isArray(geojson?.features) ? geojson.features : [];
  return features.flatMap((f) => {
    const p = f.properties ?? {};
    const type = EVENT_TYPES[p.eventtype];
    const [lon, lat] = f.geometry?.coordinates ?? [];
    if (!type || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    return [{
      type, level: p.alertlevel, name: p.name, lat, lon,
      from: String(p.fromdate ?? '').slice(0, 10), to: String(p.todate ?? '').slice(0, 10), url: gdacsLink(p.url?.report),
    }];
  });
}

export async function fetchDisasters({ today, fetchFn = globalThis.fetch, storage = defaultStorage(), timeoutMs = 8000 } = {}) {
  return cached(`gdacs:v1:${today}`, storage, async () => parseDisasters(await getJson(gdacsUrl(today), fetchFn, timeoutMs)));
}

export function nearbyDisasters(events, place, radiusKm = 500) {
  return events
    .map((e) => ({ ...e, km: Math.round(distanceKm(place, e)) }))
    .filter((e) => e.km <= radiusKm)
    .sort((a, b) => (a.level === b.level ? a.km - b.km : a.level === 'Red' ? -1 : 1));
}

const day = (iso) => ({ d: Number(iso.slice(8, 10)), m: MON[Number(iso.slice(5, 7)) - 1] });

function dateRange(from, to) {
  const a = day(from);
  if (!to || to === from) return `${a.d} ${a.m}`;
  const b = day(to);
  return a.m === b.m ? `${a.d}–${b.d} ${b.m}` : `${a.d} ${a.m} – ${b.d} ${b.m}`;
}

export function disasterLine(e) {
  return `Recent ${e.level} alert: ${e.name}, ${dateRange(e.from, e.to)}, ${e.km} km away`;
}
