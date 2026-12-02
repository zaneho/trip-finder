// Getting there: estimated flight time from distance, and the time difference from
// Singapore on the trip's start date (so daylight saving is right).

// Rough non-stop estimate: ~800 km/h cruise plus ~30 min for take-off and landing,
// rounded to the nearest half hour, at least 1 hour.
export function flightHours(km) {
  return Math.max(1, Math.round((km / 800 + 0.5) * 2) / 2);
}

export function flightLine(km) {
  return `About ${flightHours(km)} h flight`;
}

export function utcOffsetMinutes(timeZone, isoDate) {
  const at = new Date(`${isoDate}T12:00:00Z`);
  const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  if (!m) return 0; // "GMT" alone means UTC+0
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

export function timeDifferenceLine(timeZone, isoDate) {
  if (!timeZone) return null;
  let diff;
  try {
    diff = utcOffsetMinutes(timeZone, isoDate) - utcOffsetMinutes('Asia/Singapore', isoDate);
  } catch {
    return null; // older browsers without 'longOffset', or an unknown zone: just leave the line out
  }
  if (diff === 0) return 'Same time as Singapore';
  const abs = Math.abs(diff);
  const h = Math.floor(abs / 60);
  const min = abs % 60;
  const span = [h ? `${h} h` : '', min ? `${min} min` : ''].filter(Boolean).join(' ');
  return `${span} ${diff > 0 ? 'ahead of' : 'behind'} Singapore`;
}
