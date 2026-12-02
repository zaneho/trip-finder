// Is the Singapore dollar strong or weak against the destination's currency right now?
// Compares today's rate with the average of the 1st of each of the last 12 months.
// Source: fawazahmed0/currency-api (no key, CORS, daily history), via jsDelivr with
// its Cloudflare mirror as a backup. Information only: it doesn't change the ranking.

const CURRENCY = {
  TH: 'thb', MY: 'myr', ID: 'idr', VN: 'vnd', KH: 'khr', PH: 'php', LA: 'lak', JP: 'jpy', KR: 'krw',
  TW: 'twd', HK: 'hkd', CN: 'cny', IN: 'inr', NP: 'npr', LK: 'lkr', MV: 'mvr', AU: 'aud', AE: 'aed',
  NZ: 'nzd', GB: 'gbp', FR: 'eur', IT: 'eur', ES: 'eur', CH: 'chf', TR: 'try',
};
const THRESHOLD = 3; // percent
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MIN_MONTHS = 6;

export const currencyOf = (country) => CURRENCY[country] ?? null;

export function snapshotDates(today) {
  const [y, m] = today.split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const back = 12 - i; // 12 months ago … 1 month ago
    const total = y * 12 + (m - 1) - back;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
  });
}

export function rateUrls(date) {
  return [
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/sgd.min.json`,
    `https://${date}.currency-api.pages.dev/v1/currencies/sgd.min.json`,
  ];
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

// date: "YYYY-MM-DD" or "latest". Dated files never change; "latest" is cached per day.
export async function fetchRates(date, { today, fetchFn = globalThis.fetch, storage = defaultStorage(), timeoutMs = 5000 } = {}) {
  const key = `rates:v1:sgd:${date === 'latest' ? `latest:${today}` : date}`;
  try {
    const hit = storage?.getItem(key);
    if (hit) return JSON.parse(hit);
  } catch { /* storage unavailable */ }

  let lastError;
  for (const url of rateUrls(date)) {
    try {
      const j = await getJson(url, fetchFn, timeoutMs);
      if (!j?.sgd || typeof j.sgd !== 'object') throw new Error(`Unexpected rates response from ${url}`);
      const value = { date: j.date, rates: j.sgd };
      try { storage?.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
      return value;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

// Today's rate plus the 12 monthly snapshots; months that fail to load are skipped.
export async function fetchRateHistory({ today, ...opts } = {}) {
  const [latest, ...months] = await Promise.allSettled([
    fetchRates('latest', { today, ...opts }),
    ...snapshotDates(today).map((d) => fetchRates(d, { today, ...opts })),
  ]);
  if (latest.status === 'rejected') throw latest.reason;
  return {
    latest: latest.value.rates,
    latestDate: latest.value.date ?? null,
    history: months.filter((m) => m.status === 'fulfilled').map((m) => m.value),
  };
}

const round1 = (x) => Math.round(x * 10) / 10;

export function rateVerdict(code, latestRates, history, date = null) {
  const rate = code ? latestRates?.[code] : undefined;
  if (!Number.isFinite(rate)) return null;
  const past = history.map((h) => h.rates?.[code]).filter(Number.isFinite);
  if (past.length < MIN_MONTHS) return null;
  const average = past.reduce((a, b) => a + b, 0) / past.length;
  const change = round1((rate / average - 1) * 100);
  const verdict = change >= THRESHOLD ? 'favourable' : change <= -THRESHOLD ? 'unfavourable' : 'usual';
  return { code, rate, average: round1(average), change, verdict, date };
}

export function formatRate(x) {
  const digits = x >= 1000 ? 0 : x >= 100 ? 1 : x >= 1 ? 2 : 3;
  return Number(x.toFixed(digits)).toLocaleString('en-US', { maximumFractionDigits: digits });
}

export function verdictLine(v) {
  // Say which day the rate is from: the source updates daily and is cached.
  const day = v.date ? ` on ${Number(v.date.slice(8, 10))} ${MON[Number(v.date.slice(5, 7)) - 1]}` : '';
  const rate = `S$1 = ${formatRate(v.rate)} ${v.code.toUpperCase()}${day}`;
  if (v.verdict === 'favourable') return `Favourable rate: ${rate}, ${v.change}% more than the 12-month average`;
  if (v.verdict === 'unfavourable') return `Weaker rate: ${rate}, ${Math.abs(v.change)}% less than the 12-month average`;
  return `Usual rate: ${rate}, close to the 12-month average`;
}
