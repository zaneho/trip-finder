// Turn the search form's raw values (strings) into a search, or an error message.
// A blank number field is an error, never silently 0.

function wholeNumber(raw, min, max) {
  const text = String(raw ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= min && n <= max ? n : null;
}

export function parseSearch({ interests, year, month, tripDays, maxLeave }) {
  if (!interests?.length) return { error: 'Pick at least one interest.' };
  const days = wholeNumber(tripDays, 2, 21);
  if (days === null) return { error: 'Trip length must be 2 to 21 days.' };
  const leave = wholeNumber(maxLeave, 0, 15);
  if (leave === null) return { error: 'Max leave must be 0 to 15 days.' };
  return { interests: [...interests], year: Number(year), month: month ? Number(month) : null, tripDays: days, maxLeave: leave };
}
