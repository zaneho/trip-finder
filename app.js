import { buildDaysOff, listDateRanges } from './src/dates.js';
import { SINGAPORE, distanceKm, minTripDays } from './src/geo.js';
import { fetchHolidays, relabelSingapore } from './src/holidays.js';
import { rankTrips, describeTrip, noResultsMessage, noMatchMessage } from './src/score.js';
import { pickHighlights } from './src/highlights.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const form = document.getElementById('search');
const button = document.getElementById('go');
const results = document.getElementById('results');
const formError = document.getElementById('form-error');

const loadJson = (path) => fetch(path).then((r) => {
  if (!r.ok) throw new Error(`Couldn't load ${path}`);
  return r.json();
});
const dataReady = Promise.all(['data/places.json', 'data/climate.json', 'data/interests.json', 'data/highlights.json'].map(loadJson));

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

function readForm() {
  const f = new FormData(form);
  const interests = f.getAll('interest');
  const month = f.get('month') ? Number(f.get('month')) : null;
  const tripDays = Number(f.get('tripDays'));
  const maxLeave = Number(f.get('maxLeave'));
  if (interests.length === 0) return { error: 'Pick at least one interest.' };
  if (!Number.isInteger(tripDays) || tripDays < 2 || tripDays > 21) return { error: 'Trip length must be 2 to 21 days.' };
  if (!Number.isInteger(maxLeave) || maxLeave < 0 || maxLeave > 15) return { error: 'Max leave must be 0 to 15 days.' };
  return { interests, month, tripDays, maxLeave };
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

function renderTrips(trips, interests, highlightsById) {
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
      reasons));
  });
  const n = trips.length;
  const summary = n === 5 ? 'Top 5 trips' : `Only ${n} place${n === 1 ? ' matches' : 's match'} your interests for these dates`;
  results.replaceChildren(el('p', { class: 'summary' }, summary), list);
}

async function search() {
  const input = readForm();
  formError.hidden = !input.error;
  if (input.error) { formError.textContent = input.error; return; }

  button.disabled = true;
  button.textContent = 'Finding trips…';
  showMessage('Checking public holidays and weather…');
  try {
    const [places, climateById, countsById, highlightsById] = await dataReady;

    let sg;
    try {
      sg = relabelSingapore(await fetchHolidays('SG', null, { minCount: 10, fallback: false }));
    } catch {
      showMessage("Couldn't load Singapore public holidays, so leave days can't be counted.", search);
      return;
    }

    const ranges = listDateRanges({ year: 2027, month: input.month, tripDays: input.tripDays, maxLeave: input.maxLeave, daysOff: buildDaysOff(sg, 2027) });
    const reachable = places.filter((p) => minTripDays(distanceKm(SINGAPORE, p)) <= input.tripDays);
    if (ranges.length === 0 || reachable.length === 0) {
      showMessage(noResultsMessage(input));
      return;
    }

    const settled = await Promise.allSettled(reachable.map((p) => fetchHolidays(p.country, p)));
    const holidaysByPlace = Object.fromEntries(reachable.map((p, i) => [p.id, settled[i].status === 'fulfilled' ? settled[i].value : null]));

    const trips = rankTrips({ places: reachable, ranges, interests: input.interests, tripDays: input.tripDays, climateById, countsById, holidaysByPlace });
    if (trips.length === 0) showMessage(noMatchMessage(input));
    else renderTrips(trips, input.interests, highlightsById);
  } catch (err) {
    showMessage(`Something went wrong: ${err.message}`, search);
  } finally {
    button.disabled = false;
    button.textContent = 'Find trips';
  }
}

form.addEventListener('submit', (e) => { e.preventDefault(); search(); });
