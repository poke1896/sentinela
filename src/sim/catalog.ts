import type { Channel } from '../engine/types.js'

export interface City {
  name: string
  country: string
  lat: number
  lon: number
}

export const CR_CITIES: readonly City[] = [
  { name: 'San José', country: 'CR', lat: 9.9325, lon: -84.0796 },
  { name: 'Alajuela', country: 'CR', lat: 10.0163, lon: -84.2116 },
  { name: 'Heredia', country: 'CR', lat: 9.9981, lon: -84.117 },
  { name: 'Cartago', country: 'CR', lat: 9.8644, lon: -83.9194 },
  { name: 'Liberia', country: 'CR', lat: 10.6346, lon: -85.4377 },
  { name: 'Limón', country: 'CR', lat: 9.9913, lon: -83.0415 },
  { name: 'Puntarenas', country: 'CR', lat: 9.9763, lon: -84.8384 },
  { name: 'Pérez Zeledón', country: 'CR', lat: 9.373, lon: -83.703 },
  { name: 'Golfito', country: 'CR', lat: 8.639, lon: -83.166 },
  { name: 'Puerto Jiménez', country: 'CR', lat: 8.535, lon: -83.305 },
]

/** Where most cardholders live: the Gran Área Metropolitana carries most of the weight. */
export const HOME_WEIGHTS: readonly number[] = [30, 15, 12, 10, 6, 5, 6, 6, 5, 5]

export const ABROAD: readonly City[] = [
  { name: 'Miami', country: 'US', lat: 25.7617, lon: -80.1918 },
  { name: 'Ciudad de Panamá', country: 'PA', lat: 8.9824, lon: -79.5199 },
  { name: 'Managua', country: 'NI', lat: 12.115, lon: -86.2362 },
]

/** Countries that show up as the origin of card-not-present fraud in the simulation. */
export const FRAUD_ORIGINS: readonly string[] = ['NG', 'RO', 'VN', 'BR', 'RU', 'CN']

export interface MerchantType {
  name: string
  mcc: string
  channel: Channel
  /** Typical ticket in colones. */
  median: number
  weight: number
}

export const MERCHANTS: readonly MerchantType[] = [
  { name: 'Supermercado', mcc: '5411', channel: 'pos', median: 18_000, weight: 24 },
  { name: 'Soda y restaurante', mcc: '5812', channel: 'pos', median: 6_500, weight: 18 },
  { name: 'Gasolinera', mcc: '5541', channel: 'pos', median: 20_000, weight: 12 },
  { name: 'Farmacia', mcc: '5912', channel: 'pos', median: 9_000, weight: 8 },
  { name: 'Tienda de ropa', mcc: '5651', channel: 'pos', median: 25_000, weight: 5 },
  { name: 'Ferretería', mcc: '5251', channel: 'pos', median: 15_000, weight: 5 },
  { name: 'Transporte por aplicación', mcc: '4121', channel: 'ecommerce', median: 3_500, weight: 9 },
  { name: 'Servicios públicos', mcc: '4900', channel: 'ecommerce', median: 28_000, weight: 4 },
  { name: 'Streaming y suscripciones', mcc: '4899', channel: 'ecommerce', median: 5_500, weight: 4 },
  { name: 'Tienda en línea', mcc: '5999', channel: 'ecommerce', median: 22_000, weight: 6 },
  { name: 'Cajero automático', mcc: '6011', channel: 'atm', median: 40_000, weight: 5 },
]

export const ELECTRONICS: MerchantType = {
  name: 'Tienda de electrónica',
  mcc: '5732',
  channel: 'pos',
  median: 350_000,
  weight: 0,
}
