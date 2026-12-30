import { useSyncExternalStore } from 'react';
import { ItemLocation } from './model';
import { resolvePlace } from './geo';

const AUTO_KEY = 'locationAuto';
const MANUAL_KEY = 'locationManual';
const RECENT_MS = 10 * 60 * 1000;

/** null until the user decides on this device. */
export const getAutoLocation = (): boolean | null => {
  const value = localStorage.getItem(AUTO_KEY);
  return value === null ? null : value === 'true';
};

export const setAutoLocation = (value: boolean) => localStorage.setItem(AUTO_KEY, String(value));

export const getManualLocation = () => localStorage.getItem(MANUAL_KEY) === 'true';

export const setManualLocation = (value: boolean) => localStorage.setItem(MANUAL_KEY, String(value));

let last: { at: number; location: ItemLocation } | null = null;
const listeners = new Set<() => void>();

/** The position found in the last few minutes, so a quick second item doesn't wait for GPS. */
export const recentLocation = (): ItemLocation | undefined =>
  last && Date.now() - last.at < RECENT_MS ? last.location : undefined;

export const isPermissionDenied = (error: unknown) =>
  (error as GeolocationPositionError | undefined)?.code === 1;

const readPosition = (options: PositionOptions) =>
  new Promise<GeolocationPosition>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not available'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });

const round = (value: number) => Math.round(value * 1e5) / 1e5;

/** Asks the browser for the position and names the place. Coordinates alone are fine if naming fails. */
export const locate = async (): Promise<ItemLocation> => {
  const { coords } = await readPosition({
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 60000,
  }).catch((error) => {
    if (isPermissionDenied(error)) throw error;
    // Indoors GPS may never answer; Wi-Fi or cell position is still useful.
    return readPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: RECENT_MS });
  });

  const lat = round(coords.latitude);
  const lng = round(coords.longitude);
  const place = await resolvePlace(lat, lng).catch(() => ({}));
  const location: ItemLocation = {
    v: 1,
    lat,
    lng,
    acc: Math.round(coords.accuracy),
    ...place,
    src: 'gps',
  };
  last = { at: Date.now(), location };
  listeners.forEach((listener) => listener());
  return location;
};

/** Looks up the position without ever showing a prompt: only if the user allowed it before. */
export const locateQuietly = async () => {
  if (!getAutoLocation() || recentLocation()) return;
  try {
    const { state } = await navigator.permissions.query({ name: 'geolocation' });
    if (state === 'granted') await locate();
  } catch {
    // No permissions API, or no position right now: the next form will ask.
  }
};

/** The last place found since the app was opened. */
export const useLastLocation = (): ItemLocation | undefined =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => last?.location
  );
