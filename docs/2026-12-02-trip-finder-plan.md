# Trip Finder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single static web page that suggests the top 5 trips for 2027 from Singapore, using as little annual leave as possible, matched to the traveller's interests and the weather.

**Architecture:** Pure logic lives in ES modules under `src/` that run unchanged in the browser and in Node, so they can be tested with `node --test`. A one-off Node script fetches weather averages (Open-Meteo) and interest counts (Wikidata) into `data/*.json`. The page fetches holidays live (Nager.Date, HolidayExplore) on each search, then ranks trips in the browser.

**Tech Stack:** HTML, CSS, plain JavaScript ES modules, no framework and no build step. Node 22 (`node --test`, built-in `fetch`) for tests and the data script. Hosted on GitHub Pages.

**Spec:** `docs/2026-12-02-trip-finder-design.md`

## Global Constraints

- One static page, no backend, no login, no build step. Every module in `src/` must import cleanly in both the browser and Node (no Node-only APIs in `src/`).
- Year is 2027 only. A date range must start and end within 2027.
- Every API is called without a key. Allowed hosts: `date.nager.at`, `holidayexplore.com`, `archive-api.open-meteo.com`, `query.wikidata.org`.
- Visible credits in the page footer: Nager.Date, HolidayExplore (as a link to https://holidayexplore.com, required by CC BY 4.0), Open-Meteo (as a link to https://open-meteo.com, CC BY 4.0), Wikidata.
- Inputs: interests (multi-select, at least 1) from `beaches`, `snow`, `history`, `nature`, `festivals`; month 1–12 or `null` for "any month"; trip length 2–21 days; leave budget 0–15 days.
- Distance bands: under 5,500 km → 3+ days; 5,500 to 8,000 km → 5+ days; over 8,000 km → 8+ days.
- Ranking order: fewest leave days, then interest match (0–100, higher first), then weather comfort (0–100, higher first). At most one date range per place. Top 5.
- Live holiday requests time out after 5 seconds. Responses are cached in `sessionStorage`, with every access wrapped in try/catch.
- Must work at 375 px wide (phone) and on a laptop.

## Review Focus

1. **Singapore holidays fail to load** (network down, Nager slow): the page must show an error and a retry button, never results with wrong leave counts. Test in Task 3 (`fetchHolidays` rejects on timeout) and Task 6 (manual check with the network blocked).
2. **A destination's holidays fail to load**: results still appear, that place gets no clash penalty, and its card says "Couldn't check local holidays for {country}". Test in Task 5 (`rankTrips` with `holidays: null`).
3. **Trips near the end of the year**: a December search with a long trip must not produce ranges ending in 2028. Test in Task 1.
4. **Nothing fits** (e.g., 9 days with 0 leave): a message naming the limit, not an empty list. Test in Task 5 (`noResultsMessage`).
5. **Every place fails an interest** (snow in July): results still show, ranked by leave and weather, and each card explains the failed test. Test in Task 5 (`describeTrip`).

---

### Task 1: Project setup and leave-day calculator

**Files:**
- Create: `package.json`, `.gitignore`, `src/dates.js`
- Test: `tests/dates.test.js`, `tests/fixtures/sg-2027.json`

**Interfaces:**
- Produces:
  - `toISO(date: Date) -> string` (`"YYYY-MM-DD"`, UTC)
  - `addDays(iso: string, n: number) -> string`
  - `buildDaysOff(sgHolidays: {date: string, name: string}[], year: number) -> Map<string, string>`: every Saturday and Sunday of the year (value `"Weekend"`) plus each holiday (value = holiday name; a holiday on a weekend keeps the holiday name)
  - `listDateRanges({year: number, month: number|null, tripDays: number, maxLeave: number, daysOff: Map<string,string>}) -> {start: string, end: string, leaveDays: number, holidaysUsed: string[]}[]`: one entry per start date in the month (or the whole year), keeping ranges with `leaveDays <= maxLeave` and `end <= "YYYY-12-31"`. `holidaysUsed` lists the names of public holidays (not weekends) inside the range. Sorted by `leaveDays`, then `start`.

- [ ] **Step 1: Set up the project**

Run `git init` in `Project2`. Create `package.json` with `"type": "module"` and `"scripts": {"test": "node --test tests/"}`. `.gitignore`: `node_modules/`.

- [ ] **Step 2: Write the fixture and failing tests**

`tests/fixtures/sg-2027.json` is MOM's official 2027 list (all dates are public holidays; 8 Feb is the day off in lieu):

```json
[
  {"date":"2027-01-01","name":"New Year's Day"},
  {"date":"2027-02-06","name":"Chinese New Year"},
  {"date":"2027-02-07","name":"Chinese New Year"},
  {"date":"2027-02-08","name":"Chinese New Year (in lieu)"},
  {"date":"2027-03-10","name":"Hari Raya Puasa"},
  {"date":"2027-03-26","name":"Good Friday"},
  {"date":"2027-05-01","name":"Labour Day"},
  {"date":"2027-05-17","name":"Hari Raya Haji"},
  {"date":"2027-05-20","name":"Vesak Day"},
  {"date":"2027-08-09","name":"National Day"},
  {"date":"2027-10-28","name":"Deepavali"},
  {"date":"2027-12-25","name":"Christmas Day"}
]
```

`tests/dates.test.js`, using `buildDaysOff(fixture, 2027)`:

```js
// helper: find(ranges, start) returns the range starting on that date
test('Good Friday long weekend: 26–29 Mar needs 1 leave day', () => {
  const r = find(listDateRanges({year:2027, month:3, tripDays:4, maxLeave:15, daysOff}), '2027-03-26');
  assert.equal(r.end, '2027-03-29'); assert.equal(r.leaveDays, 1);
  assert.deepEqual(r.holidaysUsed, ['Good Friday']);
});
test('5 days from Good Friday needs 2 leave days', ...);           // start 2027-03-26, tripDays 5 → leaveDays 2
test('Chinese New Year 6–8 Feb needs 0 leave days', ...);           // tripDays 3 → leaveDays 0
test('Hari Raya Haji weekend 15–17 May needs 0 leave days', ...);   // tripDays 3 → leaveDays 0
test('Deepavali 28–31 Oct needs 1 leave day', ...);                 // tripDays 4 → leaveDays 1
test('maxLeave filters ranges', ...);   // month 3, tripDays 5, maxLeave 1 → every range has leaveDays <= 1
test('no range ends in 2028', ...);     // month 12, tripDays 10 → last start is 2027-12-22, every end <= '2027-12-31'
test('any month covers the whole year', ...); // month null, tripDays 2, maxLeave 0 → includes '2027-01-02' and '2027-12-25'
test('results sorted by leave then start', ...);
```

- [ ] **Step 3: Run `npm test`.** Expected: FAIL, `src/dates.js` not found.

- [ ] **Step 4: Implement `src/dates.js`** with the signatures above. Work in UTC ISO strings throughout so time zones can't shift dates.

- [ ] **Step 5: Run `npm test`.** Expected: all `dates` tests PASS.

- [ ] **Step 6: Commit** `feat: leave-day calculator for 2027 date ranges`.

---

### Task 2: Places list and distance filter

**Files:**
- Create: `data/places.json`, `src/geo.js`
- Test: `tests/geo.test.js`

**Interfaces:**
- Produces:
  - `data/places.json`: array of `{id: string, name: string, country: string (ISO 3166-1 alpha-2), lat: number, lon: number, wikidata: string, region?: string, holidayAllow?: string[]}`. `id` is a slug such as `"kyoto"`. `region` is the ISO 3166-2 code used by Nager's `counties` field.
  - `SINGAPORE = {lat: 1.3521, lon: 103.8198}`
  - `distanceKm(a: {lat, lon}, b: {lat, lon}) -> number` (great circle, Earth radius 6,371 km)
  - `minTripDays(km: number) -> 3 | 5 | 8`

- [ ] **Step 1: Write failing tests**

```js
test('band edges', () => {
  assert.equal(minTripDays(5499), 3);
  assert.equal(minTripDays(5500), 5);
  assert.equal(minTripDays(8000), 5);
  assert.equal(minTripDays(8001), 8);
});
test('Singapore to London is about 10,880 km', () => {
  const d = distanceKm(SINGAPORE, {lat: 51.5074, lon: -0.1278});
  assert.ok(Math.abs(d - 10880) < 110);
});
test('places.json is complete', () => {
  // 40 entries; unique ids; every entry has name, country, lat, lon, wikidata (/^Q\d+$/);
  // region set for perth AU-WA, sydney AU-NSW, melbourne AU-VIC, london GB-ENG, barcelona ES-CT, interlaken CH-BE
});
test('each place sits in the band the spec lists', () => {
  // spec's middle band: sapporo, sydney, melbourne, dubai → 5; far band: queenstown, london, paris, rome, barcelona, interlaken, istanbul → 8; all others → 3
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: Write `data/places.json`** with the 40 places from the spec's "Places" table. Take coordinates and the Wikidata ID from each city's Wikidata item. Leave `holidayAllow` empty for now (Task 3 fills it).

- [ ] **Step 4: Implement `src/geo.js`.**

- [ ] **Step 5: Run `npm test`.** Expected: PASS. If a place lands in a different band from the spec, stop and report it rather than changing the band rules.

- [ ] **Step 6: Commit** `feat: 40 places and distance bands`.

---

### Task 3: Holiday sources

**Files:**
- Create: `src/holidays.js`, `data/holidays-tw-2027.json`
- Modify: `data/places.json` (fill `holidayAllow` for `kuala-lumpur`, `penang`, `delhi`)
- Test: `tests/holidays.test.js`, `tests/fixtures/nager-es-2027.json`, `tests/fixtures/he-my-2027.json`

**Interfaces:**
- Produces:
  - `holidaySource(country: string) -> "nager" | "holidayexplore" | "local"`: TH, MY, IN → `"holidayexplore"`; TW → `"local"`; others → `"nager"`
  - `relabelSingapore(list: {date, name}[]) -> {date, name}[]`: renames `2027-02-08` to `"Chinese New Year (in lieu)"`
  - `filterNager(raw: NagerHoliday[], place) -> {date, name}[]`: keep only entries whose `types` include `"Public"` and that are `global: true` or whose `counties` include `place.region`
  - `filterHolidayExplore(raw, place) -> {date, name}[]`: TH keeps all; MY and IN keep only names in `place.holidayAllow`
  - `fetchHolidays(country: string, place: object|null, {fetchFn = fetch, storage = sessionStorage, timeoutMs = 5000} = {}) -> Promise<{date, name}[]>`: picks the source, applies the filter, caches by `country` + `place.id` in `storage` (try/catch around every `storage` call), rejects on timeout or non-200. `place = null` means no filtering (used for Singapore).
- Endpoints: `https://date.nager.at/api/v3/PublicHolidays/2027/{CC}`, `https://holidayexplore.com/api/v1/holidays?country={CC}&year=2027`. `"local"` loads `./data/holidays-tw-2027.json` with the same `fetchFn`.

- [ ] **Step 1: Save fixtures** by fetching the real ES and MY 2027 responses once into `tests/fixtures/`.

- [ ] **Step 2: Write failing tests**

```js
test('Nager: Barcelona keeps national and Catalan public holidays only', ...); // contains 2027-09-11 (Diada, a Catalonia-only holiday; confirm it is in the fixture) for region ES-CT; no entry whose counties exclude ES-CT; no non-Public types
test('Nager: Madrid region does not get Catalan holidays', ...);              // same fixture, region ES-MD → no 2027-09-11
test('HolidayExplore: Malaysia filtered to allow-list', ...);                 // place with holidayAllow ['New Year's Day'] → only that name survives
test('Singapore relabel', ...);                                                 // 2027-02-08 name becomes 'Chinese New Year (in lieu)'
test('source routing', ...);                                                    // TH/MY/IN/TW/JP → expected sources
test('fetchHolidays rejects on timeout', ...);   // fetchFn never resolves, timeoutMs 50 → rejects
test('fetchHolidays rejects on HTTP 500', ...);
test('fetchHolidays works when storage throws', ...); // storage whose getItem/setItem throw → still resolves
test('fetchHolidays uses the cache on the second call', ...); // fetchFn called once
```

- [ ] **Step 3: Run `npm test`.** Expected: FAIL.

- [ ] **Step 4: Implement `src/holidays.js`.** Use `AbortController` for the timeout.

- [ ] **Step 5: Run `npm test`.** Expected: PASS.

- [ ] **Step 6: Fill the hand-checked data.** Write `data/holidays-tw-2027.json` (`[{date, name}]`) from Taiwan's official 2027 government calendar. Fill `holidayAllow` for Kuala Lumpur (national plus Federal Territory), Penang (national plus Penang) and Delhi (national gazetted holidays), using names exactly as HolidayExplore returns them, checked against each country's official 2027 calendar. Record the source URLs in a `"sources"` note at the top of the commit message.

- [ ] **Step 7: Commit** `feat: live holiday sources with filtering and cache`.

---

### Task 4: Data script for weather and interests

**Files:**
- Create: `src/climate.js`, `scripts/build-data.mjs`, `data/climate.json`, `data/interests.json`
- Test: `tests/climate.test.js`

**Interfaces:**
- Consumes: `data/places.json` (Task 2)
- Produces:
  - `aggregateMonthly(daily: {time: string[], temperature_2m_max: number[], temperature_2m_min: number[], precipitation_sum: number[], snowfall_sum: number[]}) -> MonthClimate[12]` where `MonthClimate = {tmax: number, tmin: number, rainyDays: number, snowDays: number}`, all averaged per month across the years in the data, rounded to 1 decimal. A rainy day has precipitation ≥ 1 mm. A snow day has snowfall > 0 cm.
  - `data/climate.json`: `{ [placeId]: MonthClimate[12] }` (index 0 = January)
  - `data/interests.json`: `{ [placeId]: {unesco: number, parks: number, ski: number, beaches: number} }`

- [ ] **Step 1: Write failing tests** for `aggregateMonthly`: two years of a hand-made January (one day 10 mm rain, one day 2 cm snow per year) → `rainyDays: 1, snowDays: 1`; a day with 0.5 mm is not rainy; null values are skipped.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: Implement `src/climate.js`.**

- [ ] **Step 4: Run `npm test`.** Expected: PASS.

- [ ] **Step 5: Write `scripts/build-data.mjs`.**
  - Weather: one request per place to `https://archive-api.open-meteo.com/v1/archive?latitude=..&longitude=..&start_date=2021-01-01&end_date=2025-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum&timezone=auto`, then `aggregateMonthly`. Wait 1 second between requests.
  - Interests: one SPARQL query per place and category to `https://query.wikidata.org/sparql`, counting items within 150 km using `SERVICE wikibase:around` on `wdt:P625` centred on the place. Header `User-Agent: TripFinder-workshop/0.1`. Categories: `unesco` = `wdt:P1435 wd:Q9259`; `parks` = instance of (P31/P279*) national park `Q46169`; `ski` = ski resort `Q130003`; `beaches` = beach `Q40080`. Wait 1 second between queries; retry once on 429.
  - Write both JSON files with 2-space indentation.

- [ ] **Step 6: Run** `node scripts/build-data.mjs`. Expected: both files written, 40 keys each, no missing months.

- [ ] **Step 7: Spot-check** three places by hand: Sapporo has `snowDays > 5` in January and `0` in July; Phuket has `tmax >= 30` in April; Kyoto has `unesco >= 1`. Interlaken has `ski >= 1`; Bali has `beaches >= 1`. If a category returns 0 where it obviously shouldn't, try the nearest broader Wikidata class and note the change in the commit message.

- [ ] **Step 8: Commit** `feat: saved weather averages and interest counts`.

---

### Task 5: Scoring and ranking

**Files:**
- Create: `src/score.js`
- Test: `tests/score.test.js`

**Interfaces:**
- Consumes: `listDateRanges` output (Task 1), `distanceKm`, `minTripDays`, `SINGAPORE` (Task 2), `MonthClimate` and the interests file shape (Task 4)
- Produces:
  - `tripMonth(start: string, tripDays: number) -> number` (1–12): the month containing most trip days; on a tie, the start month
  - `weatherComfort(c: MonthClimate) -> number`: `100 − 5 × (degrees of tmax outside 18–30) − 5 × max(0, rainyDays − 9)`, floor 0
  - `scaleCounts(interests: object) -> object`: same shape, each count replaced by `100 × log(1+c) / log(1+max c for that category across all places)`, and 0 when the max is 0
  - `interestMatch({interests: string[], scaled, climate: MonthClimate, destHolidaysInRange: number}) -> {score: number, parts: {[interest]: number}}`
    - `history` = scaled.unesco; `nature` = scaled.parks
    - `snow` = scaled.ski if `climate.tmax <= 5 && climate.snowDays >= 1`, else 0
    - `beaches` = scaled.beaches if `climate.tmax >= 26 && climate.rainyDays < 10`, else 0
    - `festivals` = 0 / 60 / 100 for 0 / 1 / ≥2 holidays
    - `score` = mean of the parts
  - `rankTrips({places, ranges, interests, tripDays, climateById, scaledById, holidaysByPlace: {[placeId]: {date,name}[] | null}}) -> Trip[]` where `Trip = {place, start, end, leaveDays, holidaysUsed, interest, weather, clashes: {date,name}[], holidaysUnknown: boolean, climate}`. Drops places where `tripDays < minTripDays(distance)`. A clash takes 15 off `interest` (floor 0) unless `festivals` is chosen. `holidays: null` → `holidaysUnknown: true`, no clash penalty. Sorts by `leaveDays` ↑, `interest` ↓, `weather` ↓; keeps the best range per place; returns the top 5.
  - `describeTrip(trip, interests) -> string[]`: the reason lines on a card
  - `noResultsMessage({month, tripDays, maxLeave}) -> string`

- [ ] **Step 1: Write failing tests**

```js
test('weatherComfort', () => {
  assert.equal(weatherComfort({tmax:25, rainyDays:5}), 100);
  assert.equal(weatherComfort({tmax:33, rainyDays:5}), 85);
  assert.equal(weatherComfort({tmax:25, rainyDays:12}), 85);
  assert.equal(weatherComfort({tmax:15, rainyDays:12}), 70);
  assert.equal(weatherComfort({tmax:-10, rainyDays:20}), 0);
});
test('tripMonth', () => {
  assert.equal(tripMonth('2027-03-29', 5), 3);   // 3 days in Mar, 2 in Apr
  assert.equal(tripMonth('2027-03-30', 4), 3);   // 2 and 2: tie → start month
  assert.equal(tripMonth('2027-03-31', 5), 4);   // 1 day in Mar, 4 in Apr
});
test('snow gate: ski resorts in July score 0', ...);       // climate {tmax:25, snowDays:0}, scaled.ski 80 → parts.snow 0
test('snow passes in January', ...);                       // {tmax:-2, snowDays:12} → parts.snow 80
test('beach gate', ...);                                   // {tmax:24, rainyDays:3} → 0; {tmax:31, rainyDays:4} → scaled.beaches
test('festivals 0/60/100', ...);
test('equal-weight mean of interests', ...);
test('scaleCounts: max gets 100, zero gets 0, all-zero category gives 0', ...);
test('rankTrips drops places too far for the trip length', ...);  // tripDays 4 → no London
test('rankTrips: clash costs 15 unless festivals', ...);
test('rankTrips: holidays null → holidaysUnknown, no penalty', ...);
test('rankTrips: one range per place, top 5, sorted leave → interest → weather', ...);
test('describeTrip explains a failed snow test', ...);   // contains 'Ski resorts nearby, but no snow in July'
test('describeTrip warns when holidays are unknown', ...); // contains "Couldn't check local holidays for Japan"
test('noResultsMessage names the limit', ...);           // {month:4, tripDays:5, maxLeave:0} → 'No 5-day trips in April need 0 leave days. Try 1 leave day or 4 days.'
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: Implement `src/score.js`.** Country names in messages come from `Intl.DisplayNames(['en'], {type: 'region'})`.

- [ ] **Step 4: Run `npm test`.** Expected: PASS.

- [ ] **Step 5: Commit** `feat: scoring and ranking`.

---

### Task 6: The page

**Files:**
- Create: `index.html`, `styles.css`, `app.js`

**Interfaces:**
- Consumes: everything from Tasks 1–5. `app.js` loads `data/places.json`, `data/climate.json` and `data/interests.json` with `fetch`.

- [ ] **Step 1: Build the form** to match the spec's sketch: five interest toggles (at least one required), month select ("Any month" + January–December), trip-days number input (2–21, default 5), max-leave number input (0–15, default 2), "Find trips" button.

- [ ] **Step 2: Wire the search** in `app.js`:
  1. `fetchHolidays('SG', null)` → `relabelSingapore` → `buildDaysOff`. On failure, show "Couldn't load Singapore public holidays, so leave days can't be counted." with a Retry button, and stop.
  2. `listDateRanges`. If empty, show `noResultsMessage`.
  3. Fetch destination holidays for the places still in play in parallel (`Promise.allSettled`). A rejected fetch becomes `null`.
  4. `rankTrips` → render up to 5 cards with place, dates (e.g. "26–30 Mar"), leave days, holidays used, and `describeTrip` lines.
  5. Show a loading state while fetching. Disable the button during a search.

- [ ] **Step 3: Footer credits** as listed in Global Constraints.

- [ ] **Step 4: Styles.** Single column, readable at 375 px with no horizontal scroll, light and dark via `prefers-color-scheme`.

- [ ] **Step 5: Run it locally** with `npx serve .` (or `python -m http.server`) and check in the browser:
  - History + nature, March, 5 days, 2 leave → 5 cards. At least one uses Good Friday.
  - Snow, July, 5 days, 2 leave → cards still appear, each explaining no snow.
  - Snow, January, 10 days, 3 leave → a long-haul or Sapporo result is possible; no place appears twice.
  - 9 days, 0 leave → the no-results message.
  - With the network blocked for `date.nager.at` in devtools → the Singapore error and Retry button.
  - At 375 px wide → no horizontal scroll.

- [ ] **Step 6: Spot-check five results by hand** against a 2027 calendar: dates, leave days and holidays used are right.

- [ ] **Step 7: Commit** `feat: Trip Finder page`.

---

### Task 7: Publish on GitHub Pages

- [ ] **Step 1: Ask the author before creating anything public.** Confirm the repository name and that it will be public.

- [ ] **Step 2: Create the repo and push** with `gh repo create <name> --public --source . --push`.

- [ ] **Step 3: Turn on Pages** from the `main` branch root: `gh api -X POST repos/{owner}/{repo}/pages -f "source[branch]=main" -f "source[path]=/"`.

- [ ] **Step 4: Check the live URL** loads, runs a search, and that holiday requests succeed from the hosted origin (CORS check in a real browser). Report the URL.
