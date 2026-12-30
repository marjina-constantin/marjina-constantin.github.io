import { useCallback, useEffect, useRef, useState } from 'react';
import { ItemLocation, LOCATION_FIELD, locationText } from './model';
import { getAutoLocation, isPermissionDenied, locate, recentLocation } from './position';

export type LocateStatus = 'idle' | 'locating' | 'blocked' | 'failed';

// The forms prefill the UTC date, which differs from the local one around midnight.
const isToday = (date: string) => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return [now, local].some((day) => day.toISOString().slice(0, 10) === date);
};

/**
 * Location of the item in a form. A new item dated today gets the current position on its own;
 * whatever the user picks or removes wins over that. An edited item keeps what it has.
 */
export function useItemLocation(isNew: boolean, date: string, initial?: ItemLocation) {
  const [detected, setDetected] = useState<ItemLocation | undefined>(() =>
    isNew && getAutoLocation() ? recentLocation() : undefined
  );
  const [chosen, setChosen] = useState<ItemLocation | null | undefined>(undefined);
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

  const automatic = isNew ? (isToday(date) ? detected : undefined) : initial;
  const location = chosen === undefined ? automatic : chosen ?? undefined;

  // An untouched edit sends nothing, so the stored location stays as it is.
  let fields: Record<string, string[]> = {};
  if (location && (isNew || chosen)) fields = { [LOCATION_FIELD]: [locationText(location)] };
  else if (!isNew && chosen === null) fields = { [LOCATION_FIELD]: [] };

  return { location, fields, status, detect, locateNow: run, choose: setChosen, isToday: isToday(date) };
}

export type ItemLocationState = ReturnType<typeof useItemLocation>;
