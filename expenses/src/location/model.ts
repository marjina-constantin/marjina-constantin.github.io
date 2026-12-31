export const LOCATION_FIELD = 'field_location';

/** Where an item happened. Everything except `v` is optional: an old item added to a trip has no coordinates. */
export interface ItemLocation {
  v: 1;
  lat?: number;
  lng?: number;
  /** GPS accuracy in meters. */
  acc?: number;
  /** ISO country code, e.g. "RO". */
  cc?: string;
  city?: string;
  src?: 'gps' | 'manual' | 'trip';
  /** Trip id. */
  trip?: string;
}

/** Reads the JSON stored in Drupal, or an already parsed location. Anything else is "no location". */
export const parseLocation = (value: unknown): ItemLocation | undefined => {
  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
  return (parsed as ItemLocation).v === 1 ? (parsed as ItemLocation) : undefined;
};

export const hasCoordinates = (location?: ItemLocation) =>
  Number.isFinite(location?.lat) && Number.isFinite(location?.lng);

export type MapViewBox = {
  west: number;
  south: number;
  east: number;
  north: number;
};

/** True when the point sits inside the visible map, including a wrap across 180°. No box = everything with GPS. */
export const inMapView = (location: ItemLocation | undefined, box?: MapViewBox | null) => {
  if (!location || !hasCoordinates(location)) return false;
  if (!box) return true;
  const lat = location.lat as number;
  const lng = location.lng as number;
  if (lat < box.south || lat > box.north) return false;
  if (box.west <= box.east) return lng >= box.west && lng <= box.east;
  return lng >= box.west || lng <= box.east;
};

/** The text stored in Drupal, or '' when there is no location. */
export const locationText = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  const location = parseLocation(value);
  return location ? JSON.stringify(location) : '';
};
