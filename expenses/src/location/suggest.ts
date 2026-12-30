import { TransactionOrIncomeItem } from '../types/types';
import { extractHashtags } from '../utils/utils';
import { ItemLocation, parseLocation } from './model';

const NEAR_KM = 0.4;

const kmBetween = (
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
) => {
  const rad = (value: number) => (value * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
};

export interface PlaceSuggestion {
  cat: string;
  tag?: string;
  label: string;
}

const mode = (counts: Map<string, number>, total: number) => {
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!top || top[1] < 2 || top[1] / total < 0.5) return undefined;
  return top[0];
};

/** Category (and hashtag) usually used at this place. Needs at least two past expenses. */
export const suggestAtPlace = (
  raw: TransactionOrIncomeItem[],
  here?: ItemLocation
): PlaceSuggestion | null => {
  if (!here) return null;
  const hereCity = here.city?.trim().toLowerCase();
  const hereLat = here.lat;
  const hereLng = here.lng;
  const pinned = Number.isFinite(hereLat) && Number.isFinite(hereLng);
  const close: TransactionOrIncomeItem[] = [];
  const inCity: TransactionOrIncomeItem[] = [];

  for (const item of raw) {
    if (item.type !== 'transaction') continue;
    const loc = parseLocation(item.loc);
    if (!loc) continue;
    const sameCity = Boolean(hereCity && loc.city?.trim().toLowerCase() === hereCity);
    if (
      pinned &&
      Number.isFinite(loc.lat) &&
      Number.isFinite(loc.lng) &&
      kmBetween({ lat: hereLat as number, lng: hereLng as number }, { lat: loc.lat as number, lng: loc.lng as number }) <=
        NEAR_KM
    ) {
      close.push(item);
    } else if (sameCity) {
      inCity.push(item);
    }
  }

  const nearby = close.length >= 2 ? close : inCity;
  if (nearby.length < 2) return null;

  const cats = new Map<string, number>();
  const tags = new Map<string, number>();
  for (const item of nearby) {
    if (item.cat) cats.set(item.cat, (cats.get(item.cat) || 0) + 1);
    for (const tag of extractHashtags(item.dsc || '')) {
      const key = tag.toLowerCase();
      tags.set(key, (tags.get(key) || 0) + 1);
    }
  }

  const cat = mode(cats, nearby.length);
  if (!cat) return null;
  const tag = mode(tags, nearby.length);
  const where = here.city || 'here';
  return { cat, tag, label: where };
};
