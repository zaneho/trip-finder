# Trip Finder: design

Date: 2 December 2026
Status: draft for approval
Workshop brief: Project 2, Data-Driven App (must get its data from one or more public APIs)

## Intent

A Singapore-based traveller (the author) wants to decide **where and when** to go on a 2027 trip. Today that means searching "best time to visit X" one country at a time. Places can't be compared side by side, and fitting a trip around Singapore public holidays to save annual leave is worked out by hand.

The app takes the traveller's interests, a month (or "any month"), the trip length and a leave budget. It returns five concrete trip ideas, each with a place, dates, the leave days needed and the reasons it was picked.

## Success

- **Lagging (SMART):** by 31 January 2027, the author has used the app to choose and book one 2027 trip, using no more leave than the app suggested.
- **Leading:** in early use, at least one of the top 5 ideas is a place the author had not already been considering.

## Goals

- Compare about 40 places at once for a given month and trip length.
- Find the date ranges that use the fewest annual-leave days by combining Singapore public holidays and weekends.
- Mark down trips that overlap public holidays at the destination.
- Explain every result with numbers, so the ranking can be trusted.

## Non-goals (version 1)

- Flight prices, accommodation or any cost data. Every free flight API we found needs a key.
- Food as an interest. We found no free data source that measures it.
- Years other than 2027.
- Every country in the world. Version 1 covers a fixed list of about 40 places.
- Accounts, saved trips, booking.
- An AI or LLM feature. "AI" in the workshop means the app is built with AI agents.

## Anti-goals (would count as failure even if it works)

- Wrong leave counts. A suggestion that says 1 leave day but actually needs 2 breaks the app's main promise.
- Results without reasons ("Kyoto: 87%"). The author has to see why a place was picked.
- A page that breaks or hangs when one API is slow or down.

## Constraints

- About one workshop day to build.
- One static web page with no backend, no login and no build step. Hosted on GitHub Pages.
- Every API must work without a key and be callable from a browser (CORS).
- Must work on a phone and a laptop.
- Data licences require visible credits: HolidayExplore (CC BY 4.0, link required), Open-Meteo (CC BY 4.0, attribution). Open-Meteo is free for non-commercial use only, which fits this project.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **A. Everything live.** The page calls every API on each search. | The most "data-driven" in a demo. But 40 places × 5 years of weather plus Wikidata queries on every search is slow and would hit Open-Meteo's and Wikidata's limits. |
| **B. Hybrid (chosen).** Data that doesn't change (weather averages, interest counts) is fetched once by a script and saved as JSON. Holidays are fetched live on each search. | Fast, stays within rate limits, and still makes live API calls you can see during a demo. The saved data needs a script that can be re-run. |
| **C. Everything fetched in advance.** All data, including holidays, saved as JSON. | Simplest and fully offline. But the page makes no live API calls, which goes against the Data-Driven App brief. |

**Chosen: B**, agreed with the author in the interview (round 5, Q5).

## Inputs

| Input | Form | Notes |
|---|---|---|
| Interests | Multi-select, at least 1: beaches, snow & skiing, history & heritage, nature & hiking, festivals | |
| When | A month in 2027, or "any month" | "Any month" searches all of 2027 |
| Trip length | Whole days, 2 to 21 | Days you fly out and back both count as trip days |
| Leave budget | Maximum annual-leave days, 0 to 15 | |

## Output

The top 5 trip ideas. Each shows:
- the place and country
- the dates (start to end)
- the leave days needed, and which Singapore holidays the trip uses
- the reasons as numbers: typical high and low temperature, rainy days, snow days where relevant, and the interest counts behind the match (for example "4 UNESCO sites within 150 km")
- a warning if the trip overlaps a holiday at the destination ("Overlaps Golden Week: 29 Apr, 3–5 May"), or a highlight instead if festivals is one of the chosen interests

Text sketch (phone width):

```
┌───────────────────────────────┐
│ Trip Finder 2027              │
│ [beaches] [snow] [history✓]   │
│ [nature✓] [festivals]         │
│ When: [ March ▾]  Days: [5]   │
│ Max leave: [2]   [Find trips] │
├───────────────────────────────┤
│ 1  Kyoto, Japan               │
│    26–30 Mar · 2 leave days   │
│    Uses Good Friday, 26 Mar   │
│    15°/5° · 8 rainy days      │
│    17 UNESCO sites · 3 parks  │
│    No local holidays          │
│ 2  …                          │
├───────────────────────────────┤
│ Data: Nager.Date ·            │
│ HolidayExplore · Open-Meteo · │
│ Wikidata                      │
└───────────────────────────────┘
```

## How a search works

1. **Fetch Singapore holidays** (live) and build a set of days off: Saturdays, Sundays and Singapore public holidays.
2. **List candidate date ranges.** For each start date in the chosen month (or all of 2027), take a range of *trip length* consecutive days. Leave needed = the days in the range that aren't days off. Keep ranges where leave needed ≤ leave budget.
3. **Filter places by trip length.** Distance from Singapore (straight-line, from saved coordinates) sets a minimum trip length:
   - under 5,500 km (Southeast and East Asia, including Japan and Korea): 3 days or more
   - 5,500 to 8,000 km (most of Australia, the Middle East, South Asia): 5 days or more
   - over 8,000 km (Europe, the Americas): 8 days or more
4. **Fetch destination holidays** (live) for the countries still in play, once per country per session.
5. **Score each (place, date range) pair**, then rank:
   - first by fewest leave days
   - then by interest match (0–100)
   - then by weather comfort (0–100)
   - a holiday clash at the destination takes 15 points off the interest match. If festivals is chosen, there's no penalty, because the holidays are already counted in the festivals score.
6. **Show the top 5**, with at most one date range per place so the list isn't five versions of the same trip.

### Scoring rules

All weather figures are for the month in which most of the trip falls, using the saved 5-year averages (2021–2025). If a trip splits evenly across two months, use the month it starts in.

**Weather comfort (0–100)**, used as the final tie-breaker for every search:
- 100 when the average daily high is between 18 and 30°C and there are fewer than 10 rainy days (≥ 1 mm) in the month.
- Lose 5 points for each degree outside 18–30°C, and 5 points for each rainy day above 9. The minimum is 0.

**Interest match (0–100)**: each chosen interest gets its own score, and the match is their equal-weight average. Counts are scaled 0–100 across the 40 places on a log scale (log(1 + count)), so one place with 60 sites doesn't flatten the rest, and a count of zero scores 0.
- **History & heritage:** UNESCO World Heritage sites within 150 km.
- **Nature & hiking:** national parks and protected areas within 150 km.
- **Snow & skiing:** ski resorts within 150 km, scaled. **This is 0 unless the month passes the snow test**: average high of 5°C or less, and snowfall recorded in the month. A ski area in July scores nothing.
- **Beaches:** beaches within 150 km, scaled. **This is 0 unless the month passes the beach test**: average high of 26°C or more, and fewer than 10 rainy days.
- **Festivals:** worked out per date range, not saved ahead of time. 0 destination public holidays during the trip scores 0, 1 scores 60, and 2 or more scores 100.

Each card shows the numbers behind every score, including a failed test ("Ski resorts nearby, but no snow in July").

## Data sources (all tested 2 December 2026)

| Data | Source and endpoint | Fetched | Notes from testing |
|---|---|---|---|
| Singapore holidays 2027 | Nager.Date `https://date.nager.at/api/v3/PublicHolidays/2027/SG` | Live | CORS `*`, no key. 10 of 11 dates match MOM. Nager lists Mon 8 Feb as "Chinese New Year". MOM lists Sun 7 Feb as Chinese New Year day 2, with Mon 8 Feb off in lieu. Leave counts are the same; the app relabels 8 Feb as "Chinese New Year (in lieu)". |
| Destination holidays (most countries) | Nager.Date `.../PublicHolidays/2027/{CC}` | Live | 204 countries. Missing TH, MY, TW, IN. |
| Thailand, Malaysia, India holidays | HolidayExplore `https://holidayexplore.com/api/v1/holidays?country={CC}&year=2027` | Live | CORS `*`, no key, 60 requests/minute, CC BY 4.0 with a visible link required. Malaysia mixes national and state holidays (state only appears in the name). The India list looks like a Mumbai bank calendar. The app filters each list to holidays that apply to the cities on our list, using a saved allow-list per city. |
| Taiwan holidays | Hand-entered `data/holidays-tw-2027.json`, from Taiwan's official 2027 calendar | Saved | Labelled "source: official calendar" in the app. |
| Weather averages | Open-Meteo archive `https://archive-api.open-meteo.com/v1/archive` (daily `temperature_2m_max`, `temperature_2m_min`, `precipitation_sum`, `snowfall_sum`, 2021–2025) | Saved by script | CORS `*`, no key. Non-commercial use only. |
| Interest counts | Wikidata SPARQL `https://query.wikidata.org/sparql` (`wikibase:around`, 150 km radius) | Saved by script | CORS `*`, no key. Send a descriptive User-Agent from the script. |

**Which destination holidays count** (as a clash, or towards festivals):
- From Nager.Date: only holidays whose `types` include `Public`. Bank, Optional, School and Observance-only days are ignored. A holiday counts if it is national (`global: true`), or if its `counties` list includes the place's region code (for example `ES-CT` for Barcelona, `AU-NSW` for Sydney). Each place in `places.json` gets an optional `region` code for this.
- From HolidayExplore: only holidays on the place's allow-list (Malaysia and India, see the places list).

**Fallback when a destination's 2027 holidays can't be found** (added 2 December 2026 at the author's request): if the 2027 source fails or returns nothing, the app fetches `https://caldays.com/api/holidays/{cc}` (no key, CORS `*`, CC BY 4.0 with a visible link). caldays currently serves 2026 only, so each holiday is moved to the same date in 2027 and marked as an estimate, and the card says "Local holidays estimated from 2026 dates". Fixed-date holidays stay right; lunar and Islamic ones can be out by about 11 days. Singapore never falls back, because an estimated Singapore list would make leave counts wrong. This covers Laos, Nepal, Sri Lanka and the Maldives, which have no 2027 source (Laos and Maldives names come back in the local script).

Ruled out during testing: REST Countries v3.1 (deprecated, returns an error), caldays (returns 2026 data only), the free-apis.github.io browser (its data host no longer exists).

## Places

40 places, each a city or region with its country, coordinates, Wikidata ID and, where needed, a region code. Weighted towards popular trips from Singapore, with a few long-haul places. **The author reviews this draft along with this document**, so the build doesn't have to stop for it. The builder looks up coordinates and Wikidata IDs. Distances are rough great-circle figures from Singapore.

| Band | Places |
|---|---|
| Under 5,500 km (3+ days) | Bangkok TH · Chiang Mai TH · Phuket TH · Kuala Lumpur MY · Penang MY · Bali ID · Yogyakarta ID · Hanoi VN · Ho Chi Minh City VN · Da Nang VN · Siem Reap KH · Cebu PH · El Nido PH · Luang Prabang LA · Tokyo JP · Kyoto JP · Okinawa JP · Seoul KR · Busan KR · Taipei TW · Hong Kong HK · Shanghai CN · Beijing CN · Chengdu CN · Delhi IN · Kathmandu NP · Kandy LK · Malé MV · Perth AU (region AU-WA) |
| 5,500–8,000 km (5+ days) | Sapporo JP · Sydney AU (AU-NSW) · Melbourne AU (AU-VIC) · Dubai AE |
| Over 8,000 km (8+ days) | Queenstown NZ · London GB (GB-ENG) · Paris FR · Rome IT · Barcelona ES (ES-CT) · Interlaken CH (CH-BE) · Istanbul TR |

HolidayExplore allow-lists: Kuala Lumpur (national plus Federal Territory holidays), Penang (national plus Penang holidays), Delhi (national gazetted holidays). Thailand has no state holidays, so its list is used as is. The builder checks each allow-list once against the official government calendar.

## Files

```
Project2/
  index.html             page and layout
  app.js                 inputs, date ranges, scoring, rendering
  styles.css
  data/places.json       the ~40 places (name, country code, lat/lon, holiday allow-list where needed)
  data/climate.json      saved monthly weather averages per place
  data/interests.json    saved interest counts per place
  data/holidays-tw-2027.json
  scripts/build-data.mjs Node script: reads places.json, writes climate.json and interests.json
  docs/                  this design and the build plan
```

## Failure handling

- If a live holiday request fails or is slow (over 5 seconds), still show results, with "Couldn't check local holidays for {country}". Singapore holidays failing is the exception: without them leave counts are wrong, so the app shows an error and a retry button.
- Live holiday responses are cached in `sessionStorage` (wrapped in try/catch) so repeat searches don't call the APIs again.
- No results that fit: say which input is the limit ("No 5-day trips in April need 0 leave days. Try 1 leave day or 4 days.").

## Testing

- Unit tests for the leave count against MOM's official 2027 Singapore holiday list. Required: Chinese New Year 6–8 Feb, Good Friday 26 Mar, Hari Raya Haji 17 May, Deepavali 28 Oct.
- Unit tests for the distance filter and the date-range listing at month edges and year end.
- Spot-check five results by hand against a calendar.

## Decided by the author

- Who it's for, the problem and the success measure.
- The five interests, with food dropped.
- Specific places rather than whole countries, about 40 of them.
- Top 5 trip ideas with reasons as numbers. Ranking: leave, then interest, then weather.
- Using Singapore holidays to save leave. Destination holidays lower the score unless festivals is chosen.
- Minimum trip length by distance.
- Hybrid data approach (B). GitHub Pages hosting. 2027 only.
- Malaysia and India holidays filtered to our cities. Taiwan hand-entered.

## Calls made by the designer (author to check)

- Days you fly out and back both count as trip days.
- Distance thresholds: 5,500 km and 8,000 km.
- 150 km radius for interest counts; log scaling; equal weights across interests.
- Holiday clash = −15 points, with no penalty when festivals is chosen (the festivals score already counts the holidays).
- Snow and beach interests score 0 when the month fails the snow or beach weather test. Weather comfort is graded (−5 per degree outside 18–30°C, −5 per rainy day over 9).
- Festivals score: 0 / 60 / 100 for 0 / 1 / 2+ destination holidays.
- Only Nager.Date holidays of type `Public` count, national or matching the place's region.
- The draft list of 40 places, the distance bands they fall in, and the Malaysia and India allow-lists.
- Weather uses the month in which most of the trip falls, or the start month on an even split.
- Max one date range per place in the top 5.
- Trip length 2–21 days; leave budget 0–15.
- The data script is Node and is run by hand, not by the page.

## Left to the builder

- Visual design, within the sketch above.
- Wikidata property choices for "beach", "ski resort" and "protected area", provided they're spot-checked on 3 places.
- Exact layout of the JSON files.

## Update: any year (2 December 2026, at the author's request)

The app is no longer fixed to 2027:
- A **Year** picker offers this year and next year, worked out from today's date, so the choices roll forward each January. In December it defaults to next year.
- Trips never start before today.
- A trip may run past 31 December when next year's Singapore holidays are known (for example a Christmas trip into January). Otherwise trips end by 31 December.
- Singapore holidays must be complete for the chosen year (at least 10). Nager lists only fixed-date holidays and Chinese New Year until MOM announces the rest (usually mid-year for the following year), so an unannounced year shows "haven't all been announced yet" instead of wrong leave counts.
- Hand-entered files (Taiwan, India) apply only to their own year (`data/holidays-{cc}-{year}.json`). Other years use the caldays fallback, and cards say which year the estimate came from.
- `scripts/build-data.mjs` averages the last 5 complete years when re-run, and records them in `data/meta.json` for the footer.

## Update: safety warnings (2 December 2026, at the author's request)

Warnings only: safety never changes the ranking or hides a place (the author chose this over hiding whole-country "do not travel" places).
- **Crime, terrorism, unrest, war:** UK FCDO travel advice via the gov.uk content API (`https://www.gov.uk/api/content/foreign-travel-advice/{slug}`, no key, CORS `*`, Open Government Licence v3.0 attribution in the footer). Each card shows any alert ("UK advises against all but essential travel to parts of Thailand"), a link to the advice and when it was last updated. The UK has no advice for itself, so London shows none.
- **Natural disasters:** GDACS event list (`https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH`, no key, CORS `*`): Orange and Red alerts in the last 30 days for earthquakes, cyclones, floods, volcanoes and wildfires (droughts are left out as too broad), shown when within 500 km of the place.
- Only the countries in the top results are checked, after ranking. Advice is cached per session; disasters per day.
- Both describe the situation now, not on the trip's dates; cards say "current advice" / "recent alert", and the footer says to check official advice before booking.
- Ruled out: US State Department (no browser access), ReliefWeb (needs an approved app name), GDELT news (one request per 5 seconds), Warnely (gone).

## Update: exchange rates (2 December 2026, at the author's request)

Information only, like safety: it never changes the ranking.
- Source: fawazahmed0/currency-api (`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@{date|latest}/v1/currencies/sgd.min.json`, mirror `https://{date|latest}.currency-api.pages.dev/...`), no key, CORS `*`, covers every currency on the list (Frankfurter/ECB lacks VND, TWD, AED and others). Checked against ECB rates on 1 Dec 2026: within 0.3%.
- Verdict: today's SGD rate against the average of the 1st of each of the last 12 months. At least 3% more is "Favourable", at least 3% less is "Weaker", otherwise "Usual". Needs at least 6 months of history, otherwise no line.
- 13 small requests (today + 12 months), shared by every card; dated files are cached for the session, today's per day.

## Update: visa, getting there, calendar (2 December 2026, at the author's request)

- **Visa rules for Singapore passports:** "Can I enter?" (canienter.com, CC BY-NC 4.0). Its free live API allows only 5 checks a day, so `scripts/build-visa.mjs` downloads the dataset digest (`https://api.canienter.com/llms-full.txt`, one request) and saves Singapore's row to `data/visa.json` (revision recorded). Cards show visa-free (with days, and a red warning when the trip is longer than the allowed stay), visa on arrival, ETA, e-visa or visa required. Re-run the script to refresh.
- **Getting there:** estimated direct flight time (distance / 800 km/h + 30 min, nearest half hour) and the time difference from Singapore on the trip's start date, using each place's IANA time zone (`tz` in `data/places.json`), so daylight saving is right.
- ~~Add to calendar~~: built, then removed at the author's request (2 December 2026).

## Update: extra interests tried and removed (2 December 2026)

Seven more interests (food, theme parks, museums & art, diving, hot springs, shopping, nightlife) were built using Wikidata and OpenStreetMap counts, then removed at the author's request because the OpenStreetMap counts were too slow to collect. The app is back to the original five interests. Surprise me uses only those five.
