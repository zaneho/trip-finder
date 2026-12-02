// One-off: `node scripts/build-visa.mjs` from the project root.
// Downloads the "Can I enter?" dataset digest (one request; the live API allows only
// 5 checks a day) and saves the Singapore passport's rules for our destinations to
// data/visa.json. Re-run to refresh; the source re-verifies its data daily.

import { readFileSync, writeFileSync } from 'node:fs';
import { parseVisaRow } from '../src/visa.js';

const ISO3 = {
  TH: 'THA', MY: 'MYS', ID: 'IDN', VN: 'VNM', KH: 'KHM', PH: 'PHL', LA: 'LAO', JP: 'JPN', KR: 'KOR',
  TW: 'TWN', HK: 'HKG', CN: 'CHN', IN: 'IND', NP: 'NPL', LK: 'LKA', MV: 'MDV', AU: 'AUS', AE: 'ARE',
  NZ: 'NZL', GB: 'GBR', FR: 'FRA', IT: 'ITA', ES: 'ESP', CH: 'CHE', TR: 'TUR',
};

const res = await fetch('https://api.canienter.com/llms-full.txt', { headers: { 'User-Agent': 'TripFinder-workshop/0.1' } });
if (!res.ok) throw new Error(`HTTP ${res.status}`);
const text = await res.text();
const row = text.split('\n').find((l) => l.startsWith('SGP '));
if (!row) throw new Error('No SGP row in the dataset');
const { rules } = parseVisaRow(row);
const revision = /matrix\s+revision:\s*(\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null;

const countries = [...new Set(JSON.parse(readFileSync('data/places.json', 'utf8')).map((p) => p.country))];
const out = { passport: 'SGP', source: 'https://canienter.com', licence: 'CC BY-NC 4.0', revision, rules: {} };
for (const c of countries) {
  const rule = rules[ISO3[c]];
  if (rule) out.rules[c] = rule;
  else console.warn('no rule for', c);
}
writeFileSync('data/visa.json', JSON.stringify(out, null, 2) + '\n');
console.log('wrote', Object.keys(out.rules).length, 'countries, revision', revision);
