import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  currencyOf, snapshotDates, rateUrls, fetchRates, rateVerdict, verdictLine, formatRate,
} from '../src/currency.js';

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });

test('currency for each country on the list', () => {
  assert.equal(currencyOf('JP'), 'jpy');
  assert.equal(currencyOf('HK'), 'hkd');
  assert.equal(currencyOf('FR'), 'eur');
  assert.equal(currencyOf('MV'), 'mvr');
  assert.equal(currencyOf('XX'), null);
});

test('snapshot dates: the 1st of each of the last 12 months', () => {
  const d = snapshotDates('2026-12-02');
  assert.equal(d.length, 12);
  assert.equal(d[0], '2025-12-01');
  assert.equal(d[11], '2026-11-01');
});

test('rate URLs: jsDelivr first, Cloudflare mirror second', () => {
  assert.deepEqual(rateUrls('2026-11-01'), [
    'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@2026-11-01/v1/currencies/sgd.min.json',
    'https://2026-11-01.currency-api.pages.dev/v1/currencies/sgd.min.json',
  ]);
  assert.deepEqual(rateUrls('latest'), [
    'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/sgd.min.json',
    'https://latest.currency-api.pages.dev/v1/currencies/sgd.min.json',
  ]);
});

test('fetchRates uses the mirror when jsDelivr fails, and caches', async () => {
  const urls = [];
  const storage = memoryStorage();
  const fetchFn = async (u) => {
    urls.push(u);
    return u.includes('jsdelivr') ? { ok: false, status: 503, json: async () => ({}) } : okResponse({ date: '2026-11-01', sgd: { jpy: 120 } });
  };
  const a = await fetchRates('2026-11-01', { fetchFn, storage, today: '2026-12-02' });
  const b = await fetchRates('2026-11-01', { fetchFn, storage, today: '2026-12-02' });
  assert.deepEqual(a, { date: '2026-11-01', rates: { jpy: 120 } });
  assert.deepEqual(b, a);
  assert.equal(urls.length, 2); // jsDelivr + mirror once, then cache
});

test('fetchRates rejects when both sources fail or the body is odd', async () => {
  await assert.rejects(fetchRates('latest', { fetchFn: async () => ({ ok: false, status: 500, json: async () => ({}) }), storage: memoryStorage(), today: '2026-12-02' }));
  await assert.rejects(fetchRates('latest', { fetchFn: async () => okResponse({ nope: 1 }), storage: memoryStorage(), today: '2026-12-02' }));
});

const history = (values) => values.map((v, i) => ({ date: `2026-${String(i + 1).padStart(2, '0')}-01`, rates: { jpy: v } }));

test('favourable when S$1 buys 3% or more than the 12-month average', () => {
  const v = rateVerdict('jpy', { jpy: 123.8 }, history(Array(12).fill(118)));
  assert.equal(v.verdict, 'favourable');
  assert.equal(v.change, 4.9);
  assert.equal(v.average, 118);
});

test('unfavourable when S$1 buys 3% or less', () => {
  assert.equal(rateVerdict('jpy', { jpy: 114 }, history(Array(12).fill(118))).verdict, 'unfavourable');
});

test('about usual in between', () => {
  assert.equal(rateVerdict('jpy', { jpy: 120 }, history(Array(12).fill(118))).verdict, 'usual');
});

test('no verdict without enough history or a current rate', () => {
  assert.equal(rateVerdict('jpy', { jpy: 120 }, history([118, 118, 118, 118, 118])), null); // fewer than 6 months
  assert.equal(rateVerdict('jpy', {}, history(Array(12).fill(118))), null);
  assert.equal(rateVerdict(null, { jpy: 120 }, history(Array(12).fill(118))), null);
});

test('history entries missing the currency are skipped', () => {
  const h = [...history(Array(8).fill(118)), { date: '2026-09-01', rates: {} }];
  assert.equal(rateVerdict('jpy', { jpy: 118 }, h).average, 118);
});

test('rates are shown with sensible precision', () => {
  assert.equal(formatRate(20118.4), '20,118');
  assert.equal(formatRate(123.8018), '123.8');
  assert.equal(formatRate(26.2548), '26.25');
  assert.equal(formatRate(0.7121), '0.712');
});

test('verdict lines', () => {
  const up = rateVerdict('jpy', { jpy: 123.8 }, history(Array(12).fill(118)));
  assert.equal(verdictLine(up, 'Japanese Yen'), 'Favourable rate: S$1 = 123.8 JPY, 4.9% more than the 12-month average');
  const down = rateVerdict('jpy', { jpy: 114 }, history(Array(12).fill(118)));
  assert.equal(verdictLine(down, 'Japanese Yen'), 'Weaker rate: S$1 = 114 JPY, 3.4% less than the 12-month average');
  const same = rateVerdict('jpy', { jpy: 120 }, history(Array(12).fill(118)));
  assert.equal(verdictLine(same, 'Japanese Yen'), 'Usual rate: S$1 = 120 JPY, close to the 12-month average');
});

test('the rate line says which day the rate is from', () => {
  const v = rateVerdict('jpy', { jpy: 123.8 }, history(Array(12).fill(118)), '2026-12-01');
  assert.equal(v.date, '2026-12-01');
  assert.equal(verdictLine(v), 'Favourable rate: S$1 = 123.8 JPY on 1 Dec, 4.9% more than the 12-month average');
});

test('fetchRateHistory returns the date of the latest rates', async () => {
  const fetchFn = async (u) => ({ ok: true, status: 200, json: async () => ({ date: u.includes('@latest') ? '2026-12-01' : '2026-01-01', sgd: { jpy: 120 } }) });
  const { fetchRateHistory } = await import('../src/currency.js');
  const out = await fetchRateHistory({ today: '2026-12-02', fetchFn, storage: memoryStorage() });
  assert.equal(out.latestDate, '2026-12-01');
});
