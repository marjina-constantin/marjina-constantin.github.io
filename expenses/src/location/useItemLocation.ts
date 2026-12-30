import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ItemLocation, LOCATION_FIELD, locationText, parseLocation } from './model';
import { getAutoLocation, isPermissionDenied, locate, recentLocation } from './position';
import { activeTrip, coversDay, coversSpendDay, visibleTrips } from '../trips/model';
import { placeOf, withTrip } from '../trips/assign';
import { useTrips } from '../trips/store';

export type LocateStatus = 'idle' | 'locating' | 'blocked' | 'failed';

// The forms prefill the UTC date, which differs from the local one around midnight.
const isToday = (date: string) => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return [now, local].some((day) => day.toISOString().slice(0, 10) === date);
};

interface ItemLocationOptions {
  isNew: boolean;
  date: string;
  initial?: ItemLocation;
  /** Offer trips. Income keeps the trip it has, but is never added to one. */
  withTrips?: boolean;
}

/**
 * Place and trip of the item in a form. A new item dated today gets the current position, and
 * a new expense dated within the active trip joins it; whatever the user picks or removes wins.
 * An edited item keeps what it has.
 */
export function useItemLocation({ isNew, date, initial, withTrips = false }: ItemLocationOptions) {
  const { trips } = useTrips();
  const [detected, setDetected] = useState<ItemLocation | undefined>(() =>
    isNew && getAutoLocation() ? recentLocation() : undefined
  );
  // undefined = untouched, null = removed
  const [chosenPlace, setChosenPlace] = useState<ItemLocation | null | undefined>(undefined);
  const [chosenTrip, setChosenTrip] = useState<string | null | undefined>(undefined);
  const [status, setStatus] = useState<LocateStatus>('idle');
  const mounted = useRef(true);

  const run = useCallback(async (): Promise<ItemLocation | undefined> => {
    setStatus('locating');
    try {
      const location = await locate();
      if (mounted.current) setStatus('idle');
      return location;
    } catch (error) {
      if (mounted.current) setStatus(isPermissionDenied(error) ? 'blocked' : 'failed');
      return undefined;
    }
  }, []);

  const detect = useCallback(async () => {
    const location = await run();
    if (location && mounted.current) setDetected(location);
  }, [run]);

  useEffect(() => {
    mounted.current = true;
    if (isNew && getAutoLocation()) detect();
    return () => {
      mounted.current = false;
    };
  }, [isNew, detect]);

  const today = isToday(date);
  const automaticPlace = isNew ? (today ? detected : undefined) : placeOf(initial);
  const place = chosenPlace === undefined ? automaticPlace : chosenPlace ?? undefined;

  const initialTrip = parseLocation(initial)?.trip;
  const current = activeTrip(trips);
  const automaticTrip = isNew
    ? withTrips && current && coversDay(current, date)
      ? current.id
      : undefined
    : initialTrip;
  const tripId = chosenTrip === undefined ? automaticTrip : chosenTrip ?? undefined;
  const tripOptions = useMemo(
    () =>
      withTrips
        ? visibleTrips(trips).filter((trip) => coversSpendDay(trip, date) || trip.id === initialTrip)
        : [],
    [withTrips, trips, date, initialTrip]
  );

  // An untouched edit sends nothing, so the stored location stays as it is.
  let fields: Record<string, string[]> = {};
  if (isNew || chosenPlace !== undefined || chosenTrip !== undefined) {
    const trip = trips.find((entry) => entry.id === tripId);
    let location = withTrip(place, trip);
    // A trip this device doesn't know (yet) is kept, not dropped.
    if (tripId && !trip) location = { ...(place ?? { v: 1, src: 'trip' }), trip: tripId };
    if (location) fields = { [LOCATION_FIELD]: [locationText(location)] };
    else if (!isNew) fields = { [LOCATION_FIELD]: [] };
  }

  return {
    location: place,
    fields,
    status,
    detect,
    locateNow: run,
    choose: setChosenPlace,
    isToday: today,
    tripId,
    tripOptions,
    chooseTrip: setChosenTrip,
  };
}

export type ItemLocationState = ReturnType<typeof useItemLocation>;
