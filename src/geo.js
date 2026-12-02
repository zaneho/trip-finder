// Straight-line distance from Singapore, and the shortest trip worth taking that far.

export const SINGAPORE = { lat: 1.3521, lon: 103.8198 };

const EARTH_RADIUS_KM = 6371;
const rad = (deg) => (deg * Math.PI) / 180;

export function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function minTripDays(km) {
  if (km < 5500) return 3;
  if (km <= 8000) return 5;
  return 8;
}
