// "Add to calendar": an iCalendar (.ics) file with the trip as an all-day event and,
// when leave is needed, a reminder 8 weeks before to apply for it.

const REMINDER = '-P56D';

export function escapeText(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

// Fold to 75 octets per line (RFC 5545), continuing with a leading space.
function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '';
  for (const ch of line) {
    const limit = out.length === 0 ? 75 : 74; // continuation lines start with a space
    if (enc.encode(cur + ch).length > limit) { out.push(cur); cur = ''; }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const icsDate = (iso) => iso.replace(/-/g, '');
function dayAfter(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
const stamp = (now) => new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function buildIcs(trip, { now = new Date().toISOString() } = {}) {
  const where = trip.country && trip.country !== trip.place.name ? `${trip.place.name}, ${trip.country}` : trip.place.name;
  const leave = trip.leaveDays === 0
    ? 'No annual leave needed.'
    : `Apply for ${trip.leaveDays} day${trip.leaveDays === 1 ? '' : 's'} of annual leave.`;
  const uses = trip.holidaysUsed?.length ? ` Uses ${trip.holidaysUsed.join(', ')}.` : '';
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Trip Finder//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:trip-${trip.place.id}-${icsDate(trip.start)}@trip-finder`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${icsDate(trip.start)}`,
    `DTEND;VALUE=DATE:${icsDate(dayAfter(trip.end))}`,
    `SUMMARY:${escapeText(`Trip to ${where}`)}`,
    `DESCRIPTION:${escapeText(`${leave}${uses} Planned with Trip Finder.`)}`,
    'TRANSP:TRANSPARENT',
  ];
  if (trip.leaveDays > 0) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER:${REMINDER}`,
      `DESCRIPTION:${escapeText(`Apply for leave for your ${trip.place.name} trip`)}`, 'END:VALARM');
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function icsFileName(trip) {
  return `trip-${trip.place.id}-${trip.start}.ics`;
}
