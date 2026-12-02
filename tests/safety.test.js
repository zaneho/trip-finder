import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fcdoSlug, adviceLines, fetchAdvice, gdacsUrl, parseDisasters, nearbyDisasters, disasterLine, fetchDisasters,
} from '../src/safety.js';

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });

// --- UK travel advice (FCDO) ---------------------------------------------------

test('FCDO page names', () => {
  assert.equal(fcdoSlug('KR'), 'south-korea');
  assert.equal(fcdoSlug('AE'), 'united-arab-emirates');
  assert.equal(fcdoSlug('TR'), 'turkey');
  assert.equal(fcdoSlug('GB'), null); // the UK has no advice for itself
});

test('advice lines, most serious first', () => {
  assert.deepEqual(adviceLines([], 'Japan'), []);
  assert.deepEqual(adviceLines(['avoid_all_travel_to_parts'], 'Türkiye'), ['UK advises against all travel to parts of Türkiye']);
  assert.deepEqual(
    adviceLines(['avoid_all_but_essential_travel_to_parts', 'avoid_all_travel_to_whole_country'], 'Nowhere'),
    ['UK advises against all travel to Nowhere', 'UK advises against all but essential travel to parts of Nowhere'],
  );
  assert.deepEqual(adviceLines(['something_new'], 'X'), []); // unknown codes are ignored, not shown raw
});

test('fetchAdvice reads the gov.uk content API', async () => {
  let url;
  const body = { base_path: '/foreign-travel-advice/turkey', public_updated_at: '2026-11-18T16:36:28+00:00', details: { alert_status: ['avoid_all_travel_to_parts'] } };
  const out = await fetchAdvice('TR', { fetchFn: async (u) => { url = u; return okResponse(body); }, storage: memoryStorage() });
  assert.equal(url, 'https://www.gov.uk/api/content/foreign-travel-advice/turkey');
  assert.deepEqual(out, { statuses: ['avoid_all_travel_to_parts'], updated: '2026-11-18', url: 'https://www.gov.uk/foreign-travel-advice/turkey' });
});

test('fetchAdvice returns null for the UK without a request', async () => {
  let calls = 0;
  assert.equal(await fetchAdvice('GB', { fetchFn: async () => { calls++; return okResponse({}); }, storage: memoryStorage() }), null);
  assert.equal(calls, 0);
});

test('fetchAdvice caches per country', async () => {
  let calls = 0;
  const storage = memoryStorage();
  const fetchFn = async () => { calls++; return okResponse({ base_path: '/foreign-travel-advice/japan', public_updated_at: '2026-11-30T10:00:00Z', details: { alert_status: [] } }); };
  await fetchAdvice('JP', { fetchFn, storage });
  await fetchAdvice('JP', { fetchFn, storage });
  assert.equal(calls, 1);
});

test('fetchAdvice rejects on HTTP error and on timeout', async () => {
  await assert.rejects(fetchAdvice('JP', { fetchFn: async () => ({ ok: false, status: 503, json: async () => ({}) }), storage: memoryStorage() }));
  const hang = (u, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  await assert.rejects(fetchAdvice('JP', { fetchFn: hang, storage: memoryStorage(), timeoutMs: 50 }));
});

// --- Natural disasters (GDACS) ---------------------------------------------------

test('GDACS URL asks for Orange and Red alerts in the last 30 days, without droughts', () => {
  const u = gdacsUrl('2026-12-02');
  assert.ok(u.startsWith('https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?'));
  assert.ok(u.includes('eventlist=EQ;TC;FL;VO;WF'));
  assert.ok(u.includes('alertlevel=Orange;Red'));
  assert.ok(u.includes('fromdate=2026-11-02'));
  assert.ok(u.includes('todate=2026-12-02'));
});

const gdacs = {
  features: [
    { geometry: { type: 'Point', coordinates: [80.2, 15.8] }, properties: { eventtype: 'TC', alertlevel: 'Red', name: 'Tropical Cyclone MURASU-26', fromdate: '2026-11-01T00:00:00', todate: '2026-11-03T00:00:00', url: { report: 'https://www.gdacs.org/report.aspx?eventid=1001346' } } },
    { geometry: { type: 'Point', coordinates: [14.2, 47.4] }, properties: { eventtype: 'DR', alertlevel: 'Orange', name: 'Drought in Europe', fromdate: '2025-12-21T00:00:00', todate: '2026-11-25T00:00:00', url: { report: 'x' } } },
    { geometry: { type: 'Point', coordinates: [139.7, 35.7] }, properties: { eventtype: 'EQ', alertlevel: 'Orange', name: 'Earthquake in Japan', fromdate: '2026-11-20T03:00:00', todate: '2026-11-20T03:00:00', url: { report: 'https://www.gdacs.org/report.aspx?eventid=9' } } },
  ],
};

test('parseDisasters keeps sudden events and drops droughts', () => {
  const out = parseDisasters(gdacs);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { type: 'Cyclone', level: 'Red', name: 'Tropical Cyclone MURASU-26', lat: 15.8, lon: 80.2, from: '2026-11-01', to: '2026-11-03', url: 'https://www.gdacs.org/report.aspx?eventid=1001346' });
});

test('parseDisasters tolerates an empty or odd response', () => {
  assert.deepEqual(parseDisasters({}), []);
  assert.deepEqual(parseDisasters(null), []);
});

test('nearbyDisasters keeps events within the radius', () => {
  const events = parseDisasters(gdacs);
  const tokyo = { lat: 35.69, lon: 139.69 };
  const delhi = { lat: 28.61, lon: 77.21 };
  assert.deepEqual(nearbyDisasters(events, tokyo, 500).map((e) => e.name), ['Earthquake in Japan']);
  assert.deepEqual(nearbyDisasters(events, delhi, 500), []); // the cyclone hit ~1,500 km away
  assert.equal(nearbyDisasters(events, { lat: 13.08, lon: 80.27 }, 500)[0].km, 303); // Chennai
});

test('disasterLine', () => {
  const [cyclone] = nearbyDisasters(parseDisasters(gdacs), { lat: 13.08, lon: 80.27 }, 500);
  assert.equal(disasterLine(cyclone), 'Recent Red alert: Tropical Cyclone MURASU-26, 1–3 Nov, 303 km away');
  const [quake] = nearbyDisasters(parseDisasters(gdacs), { lat: 35.69, lon: 139.69 }, 500);
  assert.equal(disasterLine(quake), 'Recent Orange alert: Earthquake in Japan, 20 Nov, 1 km away');
});

test('fetchDisasters calls GDACS once per day and caches', async () => {
  let calls = 0;
  const storage = memoryStorage();
  const fetchFn = async () => { calls++; return okResponse(gdacs); };
  const a = await fetchDisasters({ today: '2026-12-02', fetchFn, storage });
  const b = await fetchDisasters({ today: '2026-12-02', fetchFn, storage });
  assert.equal(calls, 1);
  assert.equal(a.length, 2);
  assert.deepEqual(a, b);
});

test('report links are kept only when they are https on gdacs.org', () => {
  const withUrl = (report) => parseDisasters({ features: [{ geometry: { coordinates: [100, 13] }, properties: { eventtype: 'EQ', alertlevel: 'Red', name: 'X', fromdate: '2026-11-20', todate: '2026-11-20', url: { report } } }] })[0].url;
  assert.equal(withUrl('https://www.gdacs.org/report.aspx?eventid=1'), 'https://www.gdacs.org/report.aspx?eventid=1');
  assert.equal(withUrl('javascript:alert(1)'), null);
  assert.equal(withUrl('http://www.gdacs.org/report.aspx'), null);
  assert.equal(withUrl('https://evil.example/report'), null);
  assert.equal(withUrl('not a url'), null);
});
