// Privacy offset: move a real coordinate 1–3 km in a random direction so the
// dot is placed *near* the user, never at their exact location. A fresh random
// offset is generated each session (this runs once per join), so the same user
// lands somewhere different every time.

const EARTH_RADIUS_KM = 6371;
const RADIANS_PER_DEGREE = Math.PI / 180;

export function applyPrivacyOffset(lat: number, lng: number): { lat: number; lng: number } {
  const [distanceSeed, bearingSeed] = crypto.getRandomValues(new Uint32Array(2));
  const angle = (1 + (distanceSeed / 2 ** 32) * 2) / EARTH_RADIUS_KM;
  const bearing = (bearingSeed / 2 ** 32) * 2 * Math.PI;
  if (Math.abs(lat) === 90) {
    return { lat: Math.sign(lat) * (90 - angle / RADIANS_PER_DEGREE), lng: bearing / RADIANS_PER_DEGREE - 180 };
  }
  const latitude = lat * RADIANS_PER_DEGREE;
  const sinLatitude = Math.sin(latitude);
  const cosLatitude = Math.cos(latitude);
  const sinDestination =
    sinLatitude * Math.cos(angle) + cosLatitude * Math.sin(angle) * Math.cos(bearing);
  const destination = Math.asin(Math.max(-1, Math.min(1, sinDestination)));
  const longitudeChange = Math.atan2(
    Math.sin(bearing) * Math.sin(angle) * cosLatitude,
    Math.cos(angle) - sinLatitude * Math.sin(destination),
  );

  return {
    lat: destination / RADIANS_PER_DEGREE,
    lng: ((lng + longitudeChange / RADIANS_PER_DEGREE + 540) % 360) - 180,
  };
}

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}
