// One-off: `node scripts/build-highlights.mjs` from the project root.
// Writes data/highlights.json: for each place, a city photo and the best-known
// nearby UNESCO sites, national parks, ski resorts and beaches that have a photo.
// Photos come from Wikidata (P18 image) and Wikimedia Commons (thumbnail + credit).

import { readFileSync, writeFileSync } from 'node:fs';
import { distanceKm } from '../src/geo.js';

const places = JSON.parse(readFileSync('data/places.json', 'utf8'));
const UA = { 'User-Agent': 'TripFinder-workshop/0.1 (workshop project)' };
const RADIUS_KM = 150;
const PER_CATEGORY = 3;
const THUMB_WIDTH = 480;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, headers = {}, tries = 4) {
  for (let i = 1; ; i++) {
    const res = await fetch(url, { headers: { ...UA, ...headers } });
    if (res.ok) return res.json();
    if (i >= tries || ![429, 500, 502, 503, 504].includes(res.status)) throw new Error(`${res.status} for ${url.slice(0, 120)}`);
    await sleep(5000 * i);
  }
}

const sparql = (query) => getJson(`https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}`, { Accept: 'application/sparql-results+json' })
  .then((d) => d.results.bindings);
const fileName = (commonsUrl) => decodeURIComponent(commonsUrl.split('/').pop());

const CATEGORIES = {
  unesco: '?item wdt:P1435 wd:Q9259 .',
  parks: '?item wdt:P31/wdt:P279* wd:Q46169 .',
  ski: '?item wdt:P31 wd:Q130003 .',
  beaches: '?item wdt:P31 wd:Q40080 .',
  themeparks: 'VALUES ?cls { wd:Q194195 wd:Q2416723 wd:Q740326 } ?item wdt:P31 ?cls .',
  museums: 'VALUES ?cls { wd:Q33506 wd:Q207694 } ?item wdt:P31 ?cls .',
  hotsprings: 'VALUES ?cls { wd:Q177380 wd:Q655311 } ?item wdt:P31 ?cls .',
};

async function cityPhotos() {
  const values = places.map((p) => `wd:${p.wikidata}`).join(' ');
  const rows = await sparql(`SELECT ?item ?img WHERE { VALUES ?item { ${values} } ?item wdt:P18 ?img . }`);
  const byQid = {};
  for (const r of rows) byQid[r.item.value.split('/').pop()] ??= fileName(r.img.value);
  return byQid;
}

async function categoryItems(pattern) {
  const rows = await sparql(`SELECT ?item ?coord ?img ?links ?label WHERE {
    ${pattern} ?item wdt:P625 ?coord; wdt:P18 ?img; wikibase:sitelinks ?links .
    OPTIONAL { ?item rdfs:label ?label FILTER(lang(?label) = "en") } }`);
  const items = new Map();
  for (const r of rows) {
    if (items.has(r.item.value) || !r.label) continue; // keep items with an English name, one photo each
    const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(r.coord.value);
    if (!m) continue;
    items.set(r.item.value, { name: r.label.value, lon: Number(m[1]), lat: Number(m[2]), file: fileName(r.img.value), links: Number(r.links.value) });
  }
  return [...items.values()];
}

const stripHtml = (s) => (s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

async function commonsInfo(files) {
  const info = {};
  const unique = [...new Set(files)];
  for (let i = 0; i < unique.length; i += 50) {
    const titles = unique.slice(i, i + 50).map((f) => `File:${f}`).join('|');
    const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo'
      + `&iiprop=url|extmetadata&iiurlwidth=${THUMB_WIDTH}&iiextmetadatafilter=Artist|LicenseShortName`
      + `&titles=${encodeURIComponent(titles)}`;
    const data = await getJson(url);
    const normalized = Object.fromEntries((data.query.normalized ?? []).map((n) => [n.to, n.from]));
    for (const page of Object.values(data.query.pages)) {
      const ii = page.imageinfo?.[0];
      if (!ii?.thumburl) continue;
      const title = normalized[page.title] ?? page.title;
      const artist = stripHtml(ii.extmetadata?.Artist?.value) || 'Unknown author';
      const license = stripHtml(ii.extmetadata?.LicenseShortName?.value);
      info[title.replace(/^File:/, '')] = { thumb: ii.thumburl, page: ii.descriptionurl, credit: license ? `${artist}, ${license}` : artist };
    }
    console.log('commons', Math.min(i + 50, unique.length), '/', unique.length);
    await sleep(1000);
  }
  return info;
}

const cities = await cityPhotos();
console.log('city photos', Object.keys(cities).length);
await sleep(2000);

const nearby = Object.fromEntries(places.map((p) => [p.id, {}]));
for (const [key, pattern] of Object.entries(CATEGORIES)) {
  const items = await categoryItems(pattern);
  console.log('wikidata', key, items.length, 'items with photos');
  for (const p of places) {
    nearby[p.id][key] = items
      .filter((it) => distanceKm(p, it) <= RADIUS_KM)
      .sort((a, b) => b.links - a.links)
      .slice(0, PER_CATEGORY);
  }
  await sleep(3000);
}

const files = [
  ...Object.values(cities),
  ...Object.values(nearby).flatMap((n) => Object.values(n).flat().map((it) => it.file)),
];
const info = await commonsInfo(files);
const photo = (name, file) => (info[file] ? { name, ...info[file] } : null);

const out = {};
for (const p of places) {
  out[p.id] = { city: cities[p.wikidata] ? photo(p.name, cities[p.wikidata]) : null };
  for (const key of Object.keys(CATEGORIES)) {
    out[p.id][key] = nearby[p.id][key].map((it) => photo(it.name, it.file)).filter(Boolean);
  }
}
writeFileSync('data/highlights.json', JSON.stringify(out, null, 2) + '\n');
console.log('done');
