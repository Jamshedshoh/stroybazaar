// Places on the map.
import type { City } from "./cities";

export type Place = { lat: number; lng: number };

/** Around the country, so that a pin dropped by mistake far away is noticed. */
const BOUNDS = { south: 36.6, north: 41.1, west: 67.3, east: 75.2 };
export const inTajikistan = ({ lat, lng }: Place) => lat >= BOUNDS.south && lat <= BOUNDS.north && lng >= BOUNDS.west && lng <= BOUNDS.east;

/** Opens the place in the phone's own maps app, or on the web. */
export const mapLink = ({ lat, lng }: Place) => `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;

/** City centres: where a map opens before anything is marked. */
export const CITY_PLACES: Record<City, Place> = {
  dushanbe: { lat: 38.5598, lng: 68.787 },
  khujand: { lat: 40.2826, lng: 69.6222 },
  kulob: { lat: 37.9146, lng: 69.7845 },
  bokhtar: { lat: 37.8364, lng: 68.7803 },
  khorog: { lat: 37.4897, lng: 71.553 },
  isfara: { lat: 40.1265, lng: 70.6253 },
  istaravshan: { lat: 39.9142, lng: 69.0033 },
  panjakent: { lat: 39.4952, lng: 67.6093 },
  tursunzade: { lat: 38.5109, lng: 68.2303 },
};
