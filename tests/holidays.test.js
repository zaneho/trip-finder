import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  holidaySource, relabelSingapore, filterNager, filterHolidayExplore, fetchHolidays,
} from '../src/holidays.js';

const load = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));
const nagerES = load('nager-es-2027.json');
const heMY = load('he-my-2027.json');

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });

test('Nager: Barcelona keeps national and Catalan public holidays only', () => {
  const out = filterNager(nagerES, { id: 'barcelona', region: 'ES-CT' });
  assert.ok(out.some((h) => h.date === '2027-09-11'), 'Diada is kept');
  assert.ok(!out.some((h) => h.name === 'Day of Aragón'), 'Aragon holiday dropped');
  const allowed = new Set(nagerES.filter((h) => h.types.includes('Public') && (h.global || h.counties?.includes('ES-CT'))).map((h) => h.date + h.name));
  assert.ok(out.every((h) => allowed.has(h.date + h.name)));
});

test('Nager: Madrid region does not get Catalan holidays', () => {
  const out = filterNager(nagerES, { id: 'madrid', region: 'ES-MD' });
  assert.ok(!out.some((h) => h.date === '2027-09-11'));
  assert.ok(out.some((h) => h.date === '2027-01-01'));
});

test('Nager: non-Public types are dropped', () => {
  const raw = [
    { date: '2027-01-01', name: 'A', global: true, counties: null, types: ['Public'] },
    { date: '2027-01-02', name: 'B', global: true, counties: null, types: ['Bank'] },
    { date: '2027-01-03', name: 'C', global: true, counties: null, types: ['Observance'] },
  ];
  assert.deepEqual(filterNager(raw, { id: 'x' }), [{ date: '2027-01-01', name: 'A' }]);
});

test('HolidayExplore: Malaysia filtered to allow-list', () => {
  const out = filterHolidayExplore(heMY, { id: 'kl', country: 'MY', holidayAllow: ["New Year's Day"] });
  assert.deepEqual(out, [{ date: '2027-01-01', name: "New Year's Day" }]);
});

test('HolidayExplore: allow-list ignores "Tentative" markers', () => {
  const out = filterHolidayExplore(heMY, { id: 'kl', country: 'MY', holidayAllow: ['Hari Raya Haji'] });
  assert.deepEqual(out, [{ date: '2027-05-17', name: 'Hari Raya Haji (Tentative)' }]);
});

test('HolidayExplore: Thailand keeps every holiday', () => {
  const raw = { holidays: [{ date: '2027-04-13', name: 'Songkran Festival (Day 1)' }, { date: '2027-01-01', name: "New Year's Day" }] };
  assert.equal(filterHolidayExplore(raw, { id: 'bangkok', country: 'TH' }).length, 2);
});

test('Singapore relabel', () => {
  const out = relabelSingapore([{ date: '2027-02-08', name: 'Chinese New Year' }, { date: '2027-01-01', name: "New Year's Day" }]);
  assert.equal(out[0].name, 'Chinese New Year (in lieu)');
  assert.equal(out[1].name, "New Year's Day");
});

test('source routing', () => {
  assert.equal(holidaySource('TH'), 'holidayexplore');
  assert.equal(holidaySource('MY'), 'holidayexplore');
  assert.equal(holidaySource('IN'), 'local');
  assert.equal(holidaySource('TW'), 'local');
  assert.equal(holidaySource('AE'), 'holidayexplore');
  assert.equal(holidaySource('JP'), 'nager');
});

test('fetchHolidays calls the right URL and filters', async () => {
  let url;
  const fetchFn = async (u) => { url = u; return okResponse(nagerES); };
  const out = await fetchHolidays('ES', { id: 'barcelona', country: 'ES', region: 'ES-CT' }, { year: 2027, fetchFn, storage: memoryStorage() });
  assert.equal(url, 'https://date.nager.at/api/v3/PublicHolidays/2027/ES');
  assert.ok(out.some((h) => h.date === '2027-09-11'));
});

test('fetchHolidays with no place returns the unfiltered Nager list', async () => {
  const raw = [{ date: '2027-01-01', name: 'A', global: true, counties: null, types: ['Public'] }];
  const out = await fetchHolidays('SG', null, { year: 2027, fetchFn: async () => okResponse(raw), storage: memoryStorage() });
  assert.deepEqual(out, [{ date: '2027-01-01', name: 'A' }]);
});

test('fetchHolidays loads Taiwan from the local file', async () => {
  let url;
  const fetchFn = async (u) => { url = u; return okResponse([{ date: '2027-01-01', name: 'Founding Day' }]); };
  const out = await fetchHolidays('TW', { id: 'taipei', country: 'TW' }, { year: 2027, fetchFn, storage: memoryStorage() });
  assert.equal(url, './data/holidays-tw-2027.json');
  assert.equal(out.length, 1);
});

test('fetchHolidays rejects on timeout', async () => {
  const fetchFn = (u, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  await assert.rejects(fetchHolidays('JP', { id: 'tokyo', country: 'JP' }, { year: 2027, fetchFn, storage: memoryStorage(), timeoutMs: 50 }));
});

test('fetchHolidays rejects on HTTP 500', async () => {
  const fetchFn = async () => ({ ok: false, status: 500, json: async () => ({}) });
  await assert.rejects(fetchHolidays('JP', { id: 'tokyo', country: 'JP' }, { year: 2027, fetchFn, storage: memoryStorage() }));
});

test('fetchHolidays works when storage throws', async () => {
  const storage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  const raw = [{ date: '2027-01-01', name: 'A', global: true, counties: null, types: ['Public'] }];
  const out = await fetchHolidays('JP', { id: 'tokyo', country: 'JP' }, { year: 2027, fetchFn: async () => okResponse(raw), storage });
  assert.equal(out.length, 1);
});

test('fetchHolidays uses the cache on the second call', async () => {
  let calls = 0;
  const raw = [{ date: '2027-01-01', name: 'A', global: true, counties: null, types: ['Public'] }];
  const fetchFn = async () => { calls++; return okResponse(raw); };
  const storage = memoryStorage();
  await fetchHolidays('JP', { id: 'tokyo', country: 'JP' }, { year: 2027, fetchFn, storage });
  const again = await fetchHolidays('JP', { id: 'tokyo', country: 'JP' }, { year: 2027, fetchFn, storage });
  assert.equal(calls, 1);
  assert.equal(again.length, 1);
});

test('fetchHolidays loads India from the local file', async () => {
  let url;
  const fetchFn = async (u) => { url = u; return okResponse([{ date: '2027-03-23', name: 'Holi' }]); };
  await fetchHolidays('IN', { id: 'delhi', country: 'IN' }, { year: 2027, fetchFn, storage: memoryStorage() });
  assert.equal(url, './data/holidays-in-2027.json');
});

test('fetchHolidays rejects an empty 200 response and does not cache it', async () => {
  const storage = memoryStorage();
  let body = [];
  const fetchFn = async () => okResponse(body);
  await assert.rejects(fetchHolidays('SG', null, { year: 2027, fetchFn, storage }));
  body = [{ date: '2027-01-01', name: 'A', global: true, counties: null, types: ['Public'] }];
  assert.equal((await fetchHolidays('SG', null, { year: 2027, fetchFn, storage })).length, 1);
});

test('fetchHolidays rejects a HolidayExplore error body', async () => {
  const fetchFn = async () => okResponse({ error: 'Country not recognized' });
  await assert.rejects(fetchHolidays('MY', { id: 'kuala-lumpur', country: 'MY', holidayAllow: [] }, { year: 2027, fetchFn, storage: memoryStorage() }));
});

test('fetchHolidays enforces minCount', async () => {
  const raw = [{ date: '2027-01-01', name: 'A', global: true, counties: null, types: ['Public'] }];
  await assert.rejects(fetchHolidays('SG', null, { year: 2027, fetchFn: async () => okResponse(raw), storage: memoryStorage(), minCount: 10 }));
});

// --- previous-year fallback (caldays) -----------------------------------------

const caldaysLK = load('caldays-lk-2026.json');

test('falls back to caldays 2026 dates when the 2027 source fails', async () => {
  const urls = [];
  const fetchFn = async (u) => {
    urls.push(u);
    if (u.includes('date.nager.at')) return { ok: true, status: 204, json: async () => { throw new SyntaxError('Unexpected end of JSON input'); } };
    return okResponse(caldaysLK);
  };
  const out = await fetchHolidays('LK', { id: 'kandy', country: 'LK' }, { year: 2027, fetchFn, storage: memoryStorage() });
  assert.deepEqual(urls, ['https://date.nager.at/api/v3/PublicHolidays/2027/LK', 'https://caldays.com/api/holidays/lk']);
  assert.equal(out.length, 14);
  assert.deepEqual(out[0], { date: '2027-01-14', name: 'Tamil Thai Pongal Day', estimatedFrom: 2026 });
  assert.ok(out.every((h) => h.date.startsWith('2027-') && h.estimatedFrom === 2026));
});

test('caldays data that is already for 2027 is not marked estimated', async () => {
  const body = { year: 2027, holidays: [{ date: '2027-02-04', name: 'Independence Day' }] };
  const fetchFn = async (u) => (u.includes('caldays') ? okResponse(body) : { ok: false, status: 404, json: async () => ({}) });
  const out = await fetchHolidays('LK', { id: 'kandy', country: 'LK' }, { year: 2027, fetchFn, storage: memoryStorage() });
  assert.deepEqual(out, [{ date: '2027-02-04', name: 'Independence Day' }]);
});

test('no fallback when fallback is turned off (Singapore)', async () => {
  const urls = [];
  const fetchFn = async (u) => { urls.push(u); return okResponse([]); };
  await assert.rejects(fetchHolidays('SG', null, { year: 2027, fetchFn, storage: memoryStorage(), fallback: false }));
  assert.ok(!urls.some((u) => u.includes('caldays')));
});

test('rejects when the fallback also fails', async () => {
  const fetchFn = async () => ({ ok: false, status: 500, json: async () => ({}) });
  await assert.rejects(fetchHolidays('LK', { id: 'kandy', country: 'LK' }, { year: 2027, fetchFn, storage: memoryStorage() }));
});

// --- any year ---------------------------------------------------------------

test('fetchHolidays uses the requested year', async () => {
  let url;
  const raw = [{ date: '2028-01-01', name: 'A', global: true, counties: null, types: ['Public'] }];
  await fetchHolidays('JP', { id: 'tokyo', country: 'JP' }, { year: 2028, fetchFn: async (u) => { url = u; return okResponse(raw); }, storage: memoryStorage() });
  assert.equal(url, 'https://date.nager.at/api/v3/PublicHolidays/2028/JP');
});

test('a hand-entered file only covers its own year; other years fall back to caldays', async () => {
  const urls = [];
  const fetchFn = async (u) => {
    urls.push(u);
    if (u.startsWith('./data/')) return { ok: false, status: 404, json: async () => ({}) };
    return okResponse({ year: 2026, holidays: [{ date: '2026-10-10', name: 'National Day' }] });
  };
  const out = await fetchHolidays('TW', { id: 'taipei', country: 'TW' }, { year: 2028, fetchFn, storage: memoryStorage() });
  assert.deepEqual(urls, ['./data/holidays-tw-2028.json', 'https://caldays.com/api/holidays/tw']);
  assert.deepEqual(out, [{ date: '2028-10-10', name: 'National Day', estimatedFrom: 2026 }]);
});

test('cache is per year', async () => {
  let calls = 0;
  const storage = memoryStorage();
  const fetchFn = async (u) => { calls++; return okResponse([{ date: u.includes('2028') ? '2028-01-01' : '2027-01-01', name: 'A', global: true, counties: null, types: ['Public'] }]); };
  await fetchHolidays('JP', { id: 'tokyo', country: 'JP' }, { year: 2027, fetchFn, storage });
  const out = await fetchHolidays('JP', { id: 'tokyo', country: 'JP' }, { year: 2028, fetchFn, storage });
  assert.equal(calls, 2);
  assert.equal(out[0].date, '2028-01-01');
});

// --- outages must not turn into estimated holidays ----------------------------

test('a timeout does not fall back to estimated dates', async () => {
  const urls = [];
  const fetchFn = (u, { signal }) => {
    urls.push(u);
    if (u.includes('caldays')) return Promise.resolve(okResponse(caldaysLK));
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  };
  await assert.rejects(fetchHolidays('JP', { id: 'tokyo', country: 'JP' }, { year: 2027, fetchFn, storage: memoryStorage(), timeoutMs: 50 }));
  assert.ok(!urls.some((u) => u.includes('caldays')), 'caldays must not be called');
});

test('a server error does not fall back to estimated dates', async () => {
  const urls = [];
  const fetchFn = async (u) => { urls.push(u); return u.includes('caldays') ? okResponse(caldaysLK) : { ok: false, status: 503, json: async () => ({}) }; };
  await assert.rejects(fetchHolidays('JP', { id: 'tokyo', country: 'JP' }, { year: 2027, fetchFn, storage: memoryStorage() }));
  assert.ok(!urls.some((u) => u.includes('caldays')));
});

test('estimated (fallback) holidays are not cached; the next call tries the real source again', async () => {
  const storage = memoryStorage();
  let nagerHasData = false;
  const real = [{ date: '2027-02-04', name: 'Independence Day', global: true, counties: null, types: ['Public'] }];
  const fetchFn = async (u) => {
    if (u.includes('caldays')) return okResponse(caldaysLK);
    return nagerHasData ? okResponse(real) : { ok: true, status: 204, json: async () => { throw new SyntaxError('Unexpected end of JSON input'); } };
  };
  const first = await fetchHolidays('LK', { id: 'kandy', country: 'LK' }, { year: 2027, fetchFn, storage });
  assert.ok(first.every((h) => h.estimatedFrom));
  nagerHasData = true;
  const second = await fetchHolidays('LK', { id: 'kandy', country: 'LK' }, { year: 2027, fetchFn, storage });
  assert.deepEqual(second, [{ date: '2027-02-04', name: 'Independence Day' }]);
});

test('an allow-list that removes every holiday counts as no data and falls back', async () => {
  const urls = [];
  const fetchFn = async (u) => { urls.push(u); return u.includes('caldays') ? okResponse(caldaysLK) : okResponse(heMY); };
  const out = await fetchHolidays('MY', { id: 'kuala-lumpur', country: 'MY', holidayAllow: ['A name HolidayExplore no longer uses'] }, { year: 2027, fetchFn, storage: memoryStorage() });
  assert.ok(urls.some((u) => u.includes('caldays')));
  assert.ok(out.length > 0 && out.every((h) => h.estimatedFrom));
});

test('an incomplete list is reported with code INCOMPLETE', async () => {
  const raw = [{ date: '2028-01-01', name: 'A', global: true, counties: null, types: ['Public'] }];
  await assert.rejects(
    fetchHolidays('SG', null, { year: 2028, fetchFn: async () => okResponse(raw), storage: memoryStorage(), minCount: 10, fallback: false }),
    (err) => err.code === 'INCOMPLETE',
  );
});
