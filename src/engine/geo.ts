const EARTH_RADIUS_KM = 6371.0088

export interface Point {
  lat: number
  lon: number
}

/** Great-circle distance in kilometres (haversine formula). */
export function haversineKm(a: Point, b: Point): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Costa Rica has used UTC-6 all year round since 1992 (no daylight saving time). */
export function costaRicaHour(iso: string): number {
  const utcHour = new Date(iso).getUTCHours()
  return (utcHour + 24 - 6) % 24
}
