// "Surprise me": popular, sensible trip ideas for Singapore travellers, picked at random.
// Each one pairs interests with a month when they make sense and a trip length that
// fits the usual long weekends and school holidays.

export const PRESETS = [
  { label: 'Snowy winter escape', interests: ['snow'], month: 1, tripDays: 9, maxLeave: 5 },
  { label: 'Chinese New Year festivities', interests: ['festivals', 'history'], month: 2, tripDays: 5, maxLeave: 2 },
  { label: 'Good Friday beach escape', interests: ['beaches'], month: 3, tripDays: 4, maxLeave: 1 },
  { label: 'Spring culture trip', interests: ['history'], month: 4, tripDays: 9, maxLeave: 5 },
  { label: 'May long-weekend nature break', interests: ['nature'], month: 5, tripDays: 5, maxLeave: 2 },
  { label: 'June holiday beaches', interests: ['beaches', 'nature'], month: 6, tripDays: 7, maxLeave: 5 },
  { label: 'Southern-hemisphere ski trip', interests: ['snow'], month: 7, tripDays: 9, maxLeave: 5 },
  { label: 'National Day long weekend', interests: ['history', 'nature'], month: 8, tripDays: 4, maxLeave: 1 },
  { label: 'Island beaches in the dry season', interests: ['beaches'], month: 4, tripDays: 7, maxLeave: 4 },
  { label: 'Deepavali city break', interests: ['history', 'festivals'], month: 10, tripDays: 5, maxLeave: 2 },
  { label: 'Autumn colours and temples', interests: ['nature', 'history'], month: 11, tripDays: 9, maxLeave: 5 },
  { label: 'Year-end festive getaway', interests: ['festivals', 'snow'], month: 12, tripDays: 7, maxLeave: 4 },
  { label: 'European summer', interests: ['history', 'nature'], month: 6, tripDays: 12, maxLeave: 8 },
];

const MIN_DAYS_LEFT = 7;
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function upcomingPresets({ year, today }) {
  const [thisYear, thisMonth, thisDay] = today.split('-').map(Number);
  const daysLeft = daysInMonth(thisYear, thisMonth) - thisDay + 1;
  const roomThisMonth = (p) => daysLeft >= MIN_DAYS_LEFT && (p.month !== 12 || thisDay + p.tripDays - 1 <= 31);
  return PRESETS.filter((p) => year > thisYear || p.month > thisMonth || (p.month === thisMonth && roomThisMonth(p)));
}

// Is there any idea left for this year? If not, the app moves the year picker on.
export const hasUpcoming = ({ year, today }) => upcomingPresets({ year, today }).length > 0;

// Never the same idea twice in a row, and never a month that has already passed or
// has too few days left to start a trip (fewer than a week, or a December trip that
// would run past the end of the year).
export function pickSurprise({ random = Math.random, previous = null, year, today }) {
  const upcoming = upcomingPresets({ year, today });
  let pool = (upcoming.length ? upcoming : PRESETS).filter((p) => p !== previous);
  if (pool.length === 0) pool = PRESETS.filter((p) => p !== previous);
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}
