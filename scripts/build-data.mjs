// One-off data build: run with `node scripts/build-data.mjs` from the project root.
// Writes data/climate.json (Open-Meteo monthly averages over the last 5 complete years),
// data/meta.json (which years those are) and data/interests.json (Wikidata counts within
// 150 km, plus OpenStreetMap counts of markets, malls, bars and dive centres).
// Previously:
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
  // amusement park, theme park, water park
  themeparks: 'VALUES ?cls { wd:Q194195 wd:Q2416723 wd:Q740326 } ?item wdt:P31 ?cls .',
  // museum, art museum
  museums: 'VALUES ?cls { wd:Q33506 wd:Q207694 } ?item wdt:P31 ?cls .',
  // hot spring, onsen
  hotsprings: 'VALUES ?cls { wd:Q177380 wd:Q655311 } ?item wdt:P31 ?cls .',
  // restaurants awarded a Michelin star
  michelin: '?item wdt:P166 wd:Q20824563 .',
  // UNESCO Creative Cities with the role "City of Gastronomy" (a qualifier on the membership statement)
  gastronomy: '?st pq:P2868 wd:Q60617577 . ?item ?p ?st .',
};

// OpenStreetMap counts via Overpass, one query per place (radius in metres).
const OSM = {
  markets: ['nwr["amenity"~"^(marketplace|food_court)$"]', 15000],
  malls: ['nwr["shop"="mall"]', 15000],
  nightlife: ['nwr["amenity"~"^(bar|pub|nightclub)$"]', 10000],
  diving: ['nwr["sport"="scuba_diving"]', 50000],
};

const OVERPASS = 'https://overpass-api.de/api';
const OSM_CACHE = 'data/osm-counts.json';

// Overpass allows a couple of queries at a time per IP. Wait for a free slot
// (its /status page says when), and back off on 429 or timeouts.
async function waitForSlot() {
  for (let i = 0; i < 20; i++) {
    const text = await fetch(`${OVERPASS}/status`, { headers: UA }).then((r) => r.text()).catch(() => '');
    if (/\d+ slots? available now/.test(text)) return;
    const secs = Math.min(...[...text.matchAll(/in (\d+) seconds/g)].map((m) => Number(m[1])), 60);
    await sleep((Number.isFinite(secs) ? secs + 2 : 15) * 1000);
  }
}

async function osmCounts(p) {
  const body = Object.values(OSM).map(([sel, r]) => `${sel}(around:${r},${p.lat},${p.lon});out count;`).join('');
  const query = `[out:json][timeout:120];${body}`;
  for (let attempt = 1; attempt <= 6; attempt++) {
    await waitForSlot();
    const res = await fetch(`${OVERPASS}/interpreter`, {
      method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`, signal: AbortSignal.timeout(180000),
    }).catch((err) => ({ ok: false, status: err.name }));
    if (res.ok) {
      const data = await res.json();
      if (data.elements?.length === Object.keys(OSM).length) {
        return Object.fromEntries(Object.keys(OSM).map((k, i) => [k, Number(data.elements[i]?.tags?.total ?? 0)]));
      }
    }
    console.log(`  overpass ${p.id}: ${res.status ?? 'incomplete'}, retry ${attempt}`);
    await sleep(30000 * attempt);
  }
  throw new Error(`Overpass failed for ${p.id}`);
}

// Resumable: counts already fetched are kept in data/osm-counts.json.
async function allOsmCounts() {
  let cache = {};
  try { cache = JSON.parse(readFileSync(OSM_CACHE, 'utf8')); } catch { /* first run */ }
  for (const p of places) {
    if (cache[p.id]) continue;
    cache[p.id] = await osmCounts(p);
    writeFileSync(OSM_CACHE, JSON.stringify(cache, null, 2) + '\n');
    console.log('osm', p.id, JSON.stringify(cache[p.id]));
    await sleep(3000);
  }
  return cache;
}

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
  const osm = await allOsmCounts();
  for (const p of places) Object.assign(out[p.id], osm[p.id]);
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
