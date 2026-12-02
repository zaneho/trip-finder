import { buildDaysOff, listDateRanges } from './src/dates.js';
import { SINGAPORE, distanceKm, minTripDays } from './src/geo.js';
import { fetchHolidays, relabelSingapore } from './src/holidays.js';
import { rankTrips, describeTrip, noResultsMessage, noMatchMessage } from './src/score.js';
import { pickHighlights } from './src/highlights.js';
import { parseSearch } from './src/input.js';
import { fetchAdvice, adviceLines, fetchDisasters, nearbyDisasters, disasterLine } from './src/safety.js';
import { currencyOf, fetchRateHistory, rateVerdict, verdictLine } from './src/currency.js';
import { flightLine, timeDifferenceLine } from './src/travel.js';
import { visaLine } from './src/visa.js';
import { pickSurprise, hasUpcoming } from './src/surprise.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const form = document.getElementById('search');
const button = document.getElementById('go');
const results = document.getElementById('results');
const formError = document.getElementById('form-error');
const surpriseButton = document.getElementById('surprise');

const loadJson = (path) => fetch(path).then((r) => {
  if (!r.ok) throw new Error(`Couldn't load ${path}`);
  return r.json();
});
// Bundled data, loaded once. If a load fails, the next search (or Retry) tries again.
let dataPromise = null;
function loadData() {
  dataPromise ??= Promise.all(['data/places.json', 'data/climate.json', 'data/interests.json', 'data/highlights.json', 'data/visa.json'].map(loadJson))
    .catch((err) => { dataPromise = null; throw err; });
  return dataPromise;
}
loadData().catch(() => {}); // start early; errors surface on search

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Year choices roll forward with the calendar: this year and next. In December the
// default is next year, since most of this year has gone. Refreshed on each search,
// so a tab left open over New Year moves on too.
const yearSelect = document.getElementById('year');
const badge = document.getElementById('year-badge');
const showYear = () => { badge.textContent = yearSelect.value; };
let optionsFor = null;
function refreshYears() {
  const now = new Date();
  const thisYear = now.getFullYear();
  if (optionsFor === thisYear) return;
  const previous = Number(yearSelect.value);
  yearSelect.replaceChildren(...[thisYear, thisYear + 1].map((y) => new Option(String(y), String(y))));
  yearSelect.value = String(previous >= thisYear && previous <= thisYear + 1 ? previous : now.getMonth() === 11 ? thisYear + 1 : thisYear);
  optionsFor = thisYear;
  showYear();
}
yearSelect.addEventListener('change', showYear);
refreshYears();
fetch('data/meta.json').then((r) => (r.ok ? r.json() : null)).then((m) => {
  if (m?.climateYears) document.getElementById('climate-years').textContent = m.climateYears;
}).catch(() => {});

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  for (const c of children) node.append(c);
  return node;
}

function formatRange(start, end) {
  const [, sm, sd] = start.split('-').map(Number);
  const [, em, ed] = end.split('-').map(Number);
  return sm === em ? `${sd}–${ed} ${MON[sm - 1]}` : `${sd} ${MON[sm - 1]} – ${ed} ${MON[em - 1]}`;
}

function showVisaRevision(visa) {
  const span = document.getElementById('visa-revision');
  if (!span || !visa?.revision) return;
  const [y, m, d] = visa.revision.split('-').map(Number);
  span.textContent = `, rules as of ${d} ${MON[m - 1]} ${y}`;
}

function readForm() {
  const f = new FormData(form);
  return parseSearch({ interests: f.getAll('interest'), year: f.get('year'), month: f.get('month'), tripDays: f.get('tripDays'), maxLeave: f.get('maxLeave') });
}

function showMessage(text, retry) {
  const box = el('div', { class: 'message' }, el('p', {}, text));
  if (retry) {
    const again = el('button', { type: 'button', class: 'secondary' }, 'Retry');
    again.addEventListener('click', retry);
    box.append(again);
  }
  results.replaceChildren(box);
}

function photoStrip(photos) {
  const strip = el('div', { class: 'photos' });
  for (const p of photos) {
    const img = el('img', { src: p.thumb, alt: p.name, loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.closest('figure')?.remove());
    strip.append(el('figure', {},
      el('a', { href: p.page, target: '_blank', rel: 'noopener', title: `Photo: ${p.credit} (Wikimedia Commons)` }, img),
      el('figcaption', {}, p.name)));
  }
  return strip;
}

// Safety is shown, never used for ranking. "Current" because advice and disasters
// describe today, not the trip's dates.
function safetyBlock(t, country, safety) {
  const box = el('div', { class: 'safety' });
  const lines = el('ul', { class: 'safety-lines' });
  const advice = safety.advice.get(t.place.country);
  if (advice === 'error') {
    lines.append(el('li', { class: 'warn' }, "Couldn't check UK travel advice"));
  } else if (advice) {
    const alerts = adviceLines(advice.statuses, country);
    for (const a of alerts) lines.append(el('li', { class: 'danger' }, a));
    const link = el('a', { href: advice.url, target: '_blank', rel: 'noopener' }, alerts.length ? 'Read the UK travel advice' : 'No UK travel alerts');
    const [y, m, d] = (advice.updated || '').split('-').map(Number);
    const updated = y ? ` · current advice, updated ${d} ${MON[m - 1]} ${y}` : '';
    lines.append(el('li', { class: 'muted' }, link, updated));
  }
  if (safety.disasters === null) {
    lines.append(el('li', { class: 'warn' }, "Couldn't check recent natural disasters"));
  } else {
    for (const d of nearbyDisasters(safety.disasters, t.place)) {
      const item = el('li', { class: d.level === 'Red' ? 'danger' : 'warn' }, disasterLine(d));
      if (d.url) item.append(' · ', el('a', { href: d.url, target: '_blank', rel: 'noopener' }, 'GDACS report'));
      lines.append(item);
    }
  }
  if (lines.children.length) box.append(lines);
  return box;
}

// Is S$1 strong or weak against the local currency right now? Information only.
function rateBlock(t, rates) {
  const box = el('ul', { class: 'rate-lines' });
  if (rates === null) {
    box.append(el('li', { class: 'muted' }, "Couldn't check exchange rates"));
    return box;
  }
  const v = rateVerdict(currencyOf(t.place.country), rates.latest, rates.history, rates.latestDate);
  if (v) box.append(el('li', { class: v.verdict === 'favourable' ? 'good' : v.verdict === 'unfavourable' ? 'warn' : 'muted' }, verdictLine(v)));
  return box;
}

// Getting there: flight time, time difference on the trip's dates, and visa rules.
function travelBlock(t, visa, tripDays) {
  const box = el('ul', { class: 'travel-lines' });
  const time = timeDifferenceLine(t.place.tz, t.start);
  box.append(el('li', { class: 'muted' }, [flightLine(distanceKm(SINGAPORE, t.place)), time].filter(Boolean).join(' · ')));
  const v = visaLine(visa?.rules?.[t.place.country], tripDays);
  box.append(el('li', { class: v.tone }, v.text));
  return box;
}

function renderTrips(trips, interests, highlightsById, safety, rates, visa, tripDays) {
  const list = el('ol', { class: 'trips' });
  trips.forEach((t) => {
    const leave = t.leaveDays === 0 ? 'No leave needed' : `${t.leaveDays} leave day${t.leaveDays === 1 ? '' : 's'}`;
    const reasons = el('ul', { class: 'reasons' });
    for (const line of describeTrip(t, interests)) {
      const warn = line.startsWith('Overlaps') || line.startsWith("Couldn't") || line.startsWith('Local holidays estimated');
      reasons.append(el('li', warn ? { class: 'warn' } : {}, line));
    }
    const meta = el('p', { class: 'meta' }, el('strong', {}, formatRange(t.start, t.end)), ` · ${leave}`);
    if (t.holidaysUsed.length) meta.append(el('span', { class: 'uses' }, ` · uses ${t.holidaysUsed.join(', ')}`));
    const country = new Intl.DisplayNames(['en'], { type: 'region' }).of(t.place.country);
    list.append(el('li', { class: 'trip' },
      el('h2', {}, t.place.name, country === t.place.name ? '' : el('span', { class: 'country' }, `, ${country}`)),
      meta,
      // Photos only for interests this trip actually matches (no beach photo when it's too wet for the beach).
      photoStrip(pickHighlights(highlightsById[t.place.id], interests.filter((i) => (t.parts[i] ?? 0) > 0))),
      reasons,
      travelBlock(t, visa, tripDays),
      rateBlock(t, rates),
      safetyBlock(t, country, safety)));
  });
  const n = trips.length;
  const summary = n === 5 ? 'Top 5 trips' : `Only ${n} place${n === 1 ? ' matches' : 's match'} your interests for these dates`;
  results.replaceChildren(el('p', { class: 'summary' }, summary), list);
}

// Each search gets a number; a search that finishes after a newer one has started
// is ignored, so its results can't replace the newer ones.
let latestSearch = 0;

async function search({ autoLeave = false } = {}) {
  const id = ++latestSearch;
  const isStale = () => id !== latestSearch;
  refreshYears();
  const today = localToday();
  const input = readForm();
  formError.hidden = !input.error;
  if (input.error) { formError.textContent = input.error; return; }

  button.disabled = true;
  surpriseButton.disabled = true;
  button.textContent = 'Finding trips…';
  showMessage('Checking public holidays and weather…');
  try {
    const [places, climateById, countsById, highlightsById, visa] = await loadData();
    showVisaRevision(visa);

    const { year } = input;
    const sgOptions = { year, minCount: 10, fallback: false };
    // This year's Singapore holidays are required. Next year's let a trip run past
    // 31 December; if they aren't published yet, trips must end by 31 December.
    const [sgThis, sgNext] = await Promise.allSettled([
      fetchHolidays('SG', null, sgOptions),
      fetchHolidays('SG', null, { ...sgOptions, year: year + 1 }),
    ]);
    if (isStale()) return;
    if (sgThis.status === 'rejected') {
      // "Only N holidays" means the year exists but isn't fully announced (moving
      // holidays like Hari Raya and Deepavali are missing), which retrying won't fix.
      const notAnnounced = sgThis.reason?.code === 'INCOMPLETE';
      if (notAnnounced) {
        showMessage(`Singapore's ${year} public holidays haven't all been announced yet, so leave days can't be counted. They're usually published in the middle of ${year - 1}.`);
      } else {
        showMessage(`Couldn't load Singapore public holidays for ${year}, so leave days can't be counted.`, search);
      }
      return;
    }
    const nextKnown = sgNext.status === 'fulfilled';
    const sg = relabelSingapore([...sgThis.value, ...(nextKnown ? sgNext.value : [])]);

    const rangeOptions = {
      year, month: input.month, tripDays: input.tripDays, today,
      daysOff: buildDaysOff(sg, nextKnown ? [year, year + 1] : [year]),
      lastEnd: nextKnown ? `${year + 1}-12-31` : `${year}-12-31`,
    };
    let ranges = listDateRanges({ ...rangeOptions, maxLeave: input.maxLeave });
    // Surprise ideas should always find something: raise the leave budget to the
    // smallest amount that gives a trip in that month, and say so.
    if (ranges.length === 0 && autoLeave) {
      const any = listDateRanges({ ...rangeOptions, maxLeave: 15 });
      if (any.length) {
        const need = Math.min(...any.map((r) => r.leaveDays));
        input.maxLeave = need;
        form.maxLeave.value = String(need);
        ranges = any.filter((r) => r.leaveDays <= need);
        surpriseLabel.textContent += ` (needs ${need} leave days)`;
      }
    }
    const reachable = places.filter((p) => minTripDays(distanceKm(SINGAPORE, p)) <= input.tripDays);
    if (ranges.length === 0 || reachable.length === 0) {
      showMessage(noResultsMessage({ ...input, today }));
      return;
    }

    // Destination holidays for the trip's year, plus next year's if any trip crosses into it.
    const crossesYear = ranges.some((r) => r.end > `${year}-12-31`);
    const holidaysFor = async (p) => {
      const [main, next] = await Promise.allSettled([
        fetchHolidays(p.country, p, { year }),
        crossesYear ? fetchHolidays(p.country, p, { year: year + 1 }) : Promise.resolve([]),
      ]);
      if (main.status === 'rejected') return null;
      return [...main.value, ...(next.status === 'fulfilled' ? next.value : [])];
    };
    const settled = await Promise.allSettled(reachable.map(holidaysFor));
    if (isStale()) return;
    const holidaysByPlace = Object.fromEntries(reachable.map((p, i) => [p.id, settled[i].status === 'fulfilled' ? settled[i].value : null]));

    const trips = rankTrips({ places: reachable, ranges, interests: input.interests, tripDays: input.tripDays, climateById, countsById, holidaysByPlace });
    if (trips.length === 0) {
      showMessage(noMatchMessage(input));
      return;
    }

    // Safety checks only for the countries actually shown, in parallel.
    const countries = [...new Set(trips.map((t) => t.place.country))];
    const [adviceResults, disasterResult, rates] = await Promise.all([
      Promise.allSettled(countries.map((c) => fetchAdvice(c))),
      fetchDisasters({ today }).catch(() => null),
      fetchRateHistory({ today }).catch(() => null),
    ]);
    if (isStale()) return;
    const safety = {
      advice: new Map(countries.map((c, i) => [c, adviceResults[i].status === 'fulfilled' ? adviceResults[i].value : 'error'])),
      disasters: disasterResult,
    };
    renderTrips(trips, input.interests, highlightsById, safety, rates, visa, input.tripDays);
  } catch (err) {
    if (!isStale()) showMessage(`Something went wrong: ${err.message}`, search);
  } finally {
    if (!isStale()) {
      button.disabled = false;
      surpriseButton.disabled = false;
      button.textContent = 'Find trips';
    }
  }
}

form.addEventListener('submit', (e) => { e.preventDefault(); surpriseLabel.textContent = ''; search(); });

// "Surprise me": fill the form with a popular, sensible combination and search.
const surpriseLabel = document.getElementById('surprise-label');
let lastSurprise = null;
surpriseButton.addEventListener('click', () => {
  refreshYears();
  const today = localToday();
  // Nothing left this year (e.g. late December)? Move to next year.
  if (!hasUpcoming({ year: Number(yearSelect.value), today })) {
    yearSelect.value = yearSelect.options[yearSelect.options.length - 1].value;
    showYear();
  }
  const preset = pickSurprise({ previous: lastSurprise, year: Number(yearSelect.value), today });
  lastSurprise = preset;
  for (const box of form.querySelectorAll('input[name="interest"]')) box.checked = preset.interests.includes(box.value);
  form.month.value = String(preset.month);
  form.tripDays.value = String(preset.tripDays);
  form.maxLeave.value = String(preset.maxLeave);
  surpriseLabel.textContent = `Idea: ${preset.label}`;
  search({ autoLeave: true });
});
