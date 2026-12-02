// One-off data build: run with `node scripts/build-data.mjs` from the project root.
// Writes data/climate.json (Open-Meteo monthly averages over the last 5 complete years),
// data/meta.json (which years those are) and
// data/interests.json (Wikidata counts within 150 km of each place).

import { readFileSync, writeFileSync } from 'node:fs';
import { aggregateMonthly } from '../src/climate.js';
import { distanceKm } from '../src/geo.js';

const places = JSON.parse(readFileSync('data/places.json', 'utf8'));
const UA = { 'User-Agent': 'TripFinder-workshop/0.1 (workshop project)' };
const RADIUS_KM = 150;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The last 5 complete calendar years, so re-running next year refreshes the averages.
const LAST_FULL_YEAR = new Date().getUTCFullYear() - 1;
const FIRST_YEAR = LAST_FULL_YEAR - 4;

async function getJson(url, headers = {}, tries = 4) {
  for (let i = 1; ; i++) {
    const res = await fetch(url, { headers: { ...UA, ...headers } });
    if (res.ok) return res.json();
    if (i >= tries || ![429, 500, 502, 503, 504].includes(res.status)) {
      throw new Error(`${res.status} for ${url.slice(0, 120)}`);
    }
    await sleep(5000 * i);
  }
}

async function buildClimate() {
  const out = {};
  // A place with a skiPoint (a valley town below its ski fields) also gets the
  // mountain's weather under "<id>@ski", used only for the snow test.
  const points = places.flatMap((p) => [[p.id, p], ...(p.skiPoint ? [[`${p.id}@ski`, p.skiPoint]] : [])]);
  for (const [key, pt] of points) {
    const url = 'https://archive-api.open-meteo.com/v1/archive'
      + `?latitude=${pt.lat}&longitude=${pt.lon}&start_date=${FIRST_YEAR}-01-01&end_date=${LAST_FULL_YEAR}-12-31`
      + '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum&timezone=auto';
    const data = await getJson(url);
    out[key] = aggregateMonthly(data.daily);
    console.log('climate', key);
    await sleep(2000);
  }
  return out;
}

// Each category is fetched once, worldwide, then counted per place locally.
const CATEGORIES = {
  unesco: '?item wdt:P1435 wd:Q9259 .',
  parks: '?item wdt:P31/wdt:P279* wd:Q46169 .',
  ski: '?item wdt:P31 wd:Q130003 .',
  beaches: '?item wdt:P31 wd:Q40080 .',
};

async function fetchCategory(pattern) {
  const query = `SELECT DISTINCT ?item ?coord WHERE { ${pattern} ?item wdt:P625 ?coord . }`;
  const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}`;
  const data = await getJson(url, { Accept: 'application/sparql-results+json' });
  const seen = new Set();
  const points = [];
  for (const b of data.results.bindings) {
    if (seen.has(b.item.value)) continue; // one point per item, even with several coordinates
    const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(b.coord.value);
    if (!m) continue;
    seen.add(b.item.value);
    points.push({ lon: Number(m[1]), lat: Number(m[2]) });
  }
  return points;
}

async function buildInterests() {
  const out = Object.fromEntries(places.map((p) => [p.id, {}]));
  for (const [key, pattern] of Object.entries(CATEGORIES)) {
    const points = await fetchCategory(pattern);
    console.log('wikidata', key, points.length, 'items');
    for (const p of places) {
      out[p.id][key] = points.filter((pt) => distanceKm(p, pt) <= RADIUS_KM).length;
    }
    await sleep(3000);
  }
  return out;
}

const write = (file, obj) => writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');

const only = process.argv[2]; // optional: "climate" or "interests"
if (!only || only === 'interests') write('data/interests.json', await buildInterests());
if (!only || only === 'climate') {
  write('data/climate.json', await buildClimate());
  write('data/meta.json', { climateYears: `${FIRST_YEAR}–${LAST_FULL_YEAR}` });
}
console.log('done');
