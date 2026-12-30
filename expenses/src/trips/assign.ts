import { TransactionOrIncomeItem } from '../types/types';
import { ItemLocation, LOCATION_FIELD, locationText, parseLocation } from '../location/model';
import { updateItemOffline } from '../utils/offlineAPI';
import { getItemFromDB } from '../utils/indexedDB';
import { Trip } from './model';

/** The place of an item without its trip. A country that only came from the trip is not a place. */
export const placeOf = (value: unknown): ItemLocation | undefined => {
  const location = parseLocation(value);
  if (!location || location.src === 'trip') return undefined;
  const place = { ...location };
  delete place.trip;
  return place;
};

export const withTrip = (place: ItemLocation | undefined, trip?: Trip): ItemLocation | undefined => {
  if (!trip) return place;
  if (place) return { ...place, trip: trip.id };
  // With several countries there is no telling which one it was.
  const cc = trip.countries.length === 1 ? trip.countries[0] : undefined;
  return { v: 1, ...(cc ? { cc } : {}), src: 'trip', trip: trip.id };
};

/** Same request body as the edit form, with only the location changed. */
const formDataWith = (item: TransactionOrIncomeItem, location?: ItemLocation) => ({
  type: item.type,
  title: [item.dt],
  field_amount: [item.sum],
  field_category: item.cat ? [item.cat] : [],
  field_date: [item.dt],
  field_description: [item.dsc || ''],
  [LOCATION_FIELD]: location ? [locationText(location)] : [],
});

/** Puts expenses in the trip or takes them out, through the normal offline queue. */
export const assignToTrip = async (
  trip: Trip,
  changes: { id: string; inTrip: boolean }[],
  token: string
): Promise<void> => {
  for (const { id, inTrip } of changes) {
    // Read again: the item may have been edited or synced since the list was shown.
    const item = await getItemFromDB(id);
    if (!item) continue;
    const location = withTrip(placeOf(item.loc), inTrip ? trip : undefined);
    let failure = '';
    await updateItemOffline(
      formDataWith(item, location),
      id,
      token,
      item,
      () => {},
      (error) => {
        failure = error;
      }
    );
    if (failure) throw new Error(failure);
  }
};
