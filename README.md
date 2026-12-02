# Trip Finder

Pick what you enjoy and when you'd like to go. Trip Finder suggests trips from Singapore that need the fewest days of annual leave, by fitting them around Singapore public holidays and weekends.

**Live site:** https://zaneho.github.io/trip-finder/

![Trip Finder results](docs/preview/9-visa-flight-calendar.jpg)

## What each trip shows

- Dates, leave days needed and the Singapore public holidays it uses
- Typical weather for the month, and how well the place matches your interests (beaches, snow & skiing, history & heritage, nature & hiking, festivals)
- Photos of the place and nearby highlights
- Local public holidays during the trip
- Estimated flight time, time difference and visa rules for Singapore passports
- Whether the exchange rate is favourable, compared with its 12-month average
- Current UK travel advice and recent natural-disaster alerts nearby

**Surprise me** fills the form with a popular idea, such as a Good Friday beach escape or a winter ski trip.

## How it works

A single static page with no backend and no build step. Live data is fetched in the browser on each search; slow-changing data is saved in `data/` by scripts.

| Data | Source | When |
|---|---|---|
| Public holidays | Nager.Date, HolidayExplore, caldays.com; Taiwan DGPA and India DoPT calendars | Live |
| Travel advice | UK FCDO (gov.uk content API) | Live |
| Disaster alerts | GDACS | Live |
| Exchange rates | currency-api | Live |
| Weather averages | Open-Meteo archive | `node scripts/build-data.mjs climate` |
| Interest counts | Wikidata | `node scripts/build-data.mjs interests` |
| Photos | Wikidata and Wikimedia Commons | `node scripts/build-highlights.mjs` |
| Visa rules | Can I enter? dataset | `node scripts/build-visa.mjs` |

Full attribution and licences are in the page footer.

## Run it locally

```sh
python -m http.server 8765
```

Then open http://localhost:8765.

## Tests

```sh
npm test
```

Uses Node 22's built-in test runner. The design and build plan are in `docs/`.

## Good to know

Safety advice, disaster alerts and exchange rates describe today, not your travel dates. Always check visa rules and travel advice with official sources before you book.
