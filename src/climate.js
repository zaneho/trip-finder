// Turn several years of Open-Meteo daily data into one typical year:
// for each month, the average high and low, and rainy and snowy days per month.

const RAINY_MM = 1;
const round1 = (x) => Math.round(x * 10) / 10;

export function aggregateMonthly(daily) {
  const months = Array.from({ length: 12 }, () => ({ tmax: [], tmin: [], rainy: 0, snowy: 0, years: new Set() }));
  daily.time.forEach((day, i) => {
    const tmax = daily.temperature_2m_max[i];
    if (tmax == null) return;
    const m = months[Number(day.slice(5, 7)) - 1];
    m.years.add(day.slice(0, 4));
    m.tmax.push(tmax);
    if (daily.temperature_2m_min[i] != null) m.tmin.push(daily.temperature_2m_min[i]);
    if ((daily.precipitation_sum[i] ?? 0) >= RAINY_MM) m.rainy++;
    if ((daily.snowfall_sum[i] ?? 0) > 0) m.snowy++;
  });
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return months.map((m) => (m.years.size === 0 ? null : {
    tmax: round1(mean(m.tmax)),
    tmin: round1(mean(m.tmin)),
    rainyDays: round1(m.rainy / m.years.size),
    snowDays: round1(m.snowy / m.years.size),
  }));
}
