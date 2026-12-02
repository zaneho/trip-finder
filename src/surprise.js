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

// Never the same idea twice in a row, and never a month that has already passed.
export function pickSurprise({ random = Math.random, previous = null, year, today }) {
  const [thisYear, thisMonth] = today.split('-').map(Number);
  const upcoming = PRESETS.filter((p) => year > thisYear || p.month >= thisMonth);
  let pool = (upcoming.length ? upcoming : PRESETS).filter((p) => p !== previous);
  if (pool.length === 0) pool = PRESETS.filter((p) => p !== previous);
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}
