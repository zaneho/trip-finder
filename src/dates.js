// Date ranges and leave-day counting. All dates are UTC ISO strings ("YYYY-MM-DD")
// so the user's time zone can never shift a day.

const DAY_MS = 86_400_000;

export function toISO(date) {
  return date.toISOString().slice(0, 10);
}

function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function isWeekend(iso) {
  const dow = parseISO(iso).getUTCDay();
  return dow === 0 || dow === 6;
}

export function addDays(iso, n) {
  return toISO(new Date(parseISO(iso).getTime() + n * DAY_MS));
}

// Every Saturday and Sunday of the given year(s) ("Weekend") plus each public holiday (its name).
export function buildDaysOff(sgHolidays, years) {
  const list = [years].flat();
  const daysOff = new Map();
  for (const year of list) {
    for (let d = `${year}-01-01`; d.startsWith(String(year)); d = addDays(d, 1)) {
      const dow = parseISO(d).getUTCDay();
      if (dow === 0 || dow === 6) daysOff.set(d, 'Weekend');
    }
  }
  for (const h of sgHolidays) {
    if (list.some((y) => h.date.startsWith(String(y)))) daysOff.set(h.date, h.name);
  }
  return daysOff;
}

// Trips start in the chosen year (and month), never before `today`, and end no later
// than `lastEnd` (by default 31 Dec of the chosen year; next year's end when its
// Singapore holidays are known, so a Christmas trip can run into January).
export function listDateRanges({ year, month, tripDays, maxLeave, daysOff, today = null, lastEnd = `${year}-12-31` }) {
  const yearEnd = `${year}-12-31`;
  const prefix = month == null ? `${year}-` : `${year}-${String(month).padStart(2, '0')}-`;
  const out = [];
  for (let start = `${year}-01-01`; start <= yearEnd; start = addDays(start, 1)) {
    if (!start.startsWith(prefix) || (today && start < today)) continue;
    const end = addDays(start, tripDays - 1);
    if (end > lastEnd) break;
    let leaveDays = 0;
    const holidaysUsed = [];
    for (let i = 0; i < tripDays; i++) {
      const d = addDays(start, i);
      const off = daysOff.get(d);
      if (off === undefined) leaveDays++;
      // A holiday only "saves" leave when it falls on a weekday.
      else if (off !== 'Weekend' && !isWeekend(d) && !holidaysUsed.includes(off)) holidaysUsed.push(off);
    }
    if (leaveDays <= maxLeave) out.push({ start, end, leaveDays, holidaysUsed });
  }
  return out.sort((a, b) => a.leaveDays - b.leaveDays || (a.start < b.start ? -1 : 1));
}
