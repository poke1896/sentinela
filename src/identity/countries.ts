import type { Point } from '../engine/geo.js'

/**
 * Rough geographic centre of a few countries, enough for an illustrative "impossible travel" check.
 * Countries not listed are skipped by the rule (no guess is made).
 */
export const COUNTRY_CENTROIDS: Readonly<Record<string, Point>> = {
  CR: { lat: 9.93, lon: -84.08 },
  US: { lat: 38.9, lon: -77.04 },
  PA: { lat: 8.98, lon: -79.52 },
  NI: { lat: 12.12, lon: -86.24 },
  MX: { lat: 19.43, lon: -99.13 },
  CO: { lat: 4.71, lon: -74.07 },
  GT: { lat: 14.63, lon: -90.51 },
  SV: { lat: 13.69, lon: -89.22 },
  HN: { lat: 14.07, lon: -87.19 },
  ES: { lat: 40.42, lon: -3.7 },
  GB: { lat: 51.51, lon: -0.13 },
  DE: { lat: 52.52, lon: 13.4 },
  BR: { lat: -15.79, lon: -47.88 },
  NG: { lat: 9.08, lon: 7.4 },
  RO: { lat: 44.43, lon: 26.1 },
  VN: { lat: 21.03, lon: 105.85 },
  RU: { lat: 55.75, lon: 37.62 },
  CN: { lat: 39.9, lon: 116.4 },
  IN: { lat: 28.61, lon: 77.21 },
}
