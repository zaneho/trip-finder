import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SINGAPORE, distanceKm, minTripDays } from '../src/geo.js';

const places = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url), 'utf8'));

test('band edges', () => {
  assert.equal(minTripDays(5499), 3);
  assert.equal(minTripDays(5500), 5);
  assert.equal(minTripDays(8000), 5);
  assert.equal(minTripDays(8001), 8);
});

test('Singapore to London is about 10,880 km', () => {
  const d = distanceKm(SINGAPORE, { lat: 51.5074, lon: -0.1278 });
  assert.ok(Math.abs(d - 10880) < 110, `got ${d}`);
});

test('places.json is complete', () => {
  assert.equal(places.length, 40);
  assert.equal(new Set(places.map((p) => p.id)).size, 40);
  for (const p of places) {
    assert.ok(p.name && /^[A-Z]{2}$/.test(p.country), `${p.id} name/country`);
    assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lon), `${p.id} coords`);
    assert.match(p.wikidata, /^Q\d+$/, `${p.id} wikidata`);
  }
  const regions = { perth: 'AU-WA', sydney: 'AU-NSW', melbourne: 'AU-VIC', london: 'GB-ENG', barcelona: 'ES-CT', interlaken: 'CH-BE' };
  for (const [id, region] of Object.entries(regions)) {
    assert.equal(places.find((p) => p.id === id)?.region, region, id);
  }
});

test('each place sits in the band the spec lists', () => {
  const middle = ['sapporo', 'sydney', 'melbourne', 'dubai'];
  const far = ['queenstown', 'london', 'paris', 'rome', 'barcelona', 'interlaken', 'istanbul'];
  for (const p of places) {
    const expected = far.includes(p.id) ? 8 : middle.includes(p.id) ? 5 : 3;
    const km = Math.round(distanceKm(SINGAPORE, p));
    assert.equal(minTripDays(km), expected, `${p.id} at ${km} km`);
  }
});
