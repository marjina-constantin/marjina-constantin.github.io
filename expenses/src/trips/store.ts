// Trips and home country, kept on the user in Drupal.
// Changes are saved on the device first and sent when possible, merged with what the server has.
import { useSyncExternalStore } from 'react';
import { ROOT_URL } from '../utils/constants';
import { checkAndHandleAuthError } from '../utils/authErrorHandler';
import { aadFor, decryptText, encryptText, isEncryptedText } from '../crypto/cipher';
import { getSession, isMigrationActive, parseStatus } from '../crypto/encryptionState';
import { getCryptoKey } from '../crypto/keyStore';
import { Trip, mergeTrips, parseTrips, registerTripsLogout, tripsText } from './model';

const TRIPS_FIELD = 'field_trips';
const HOME_COUNTRY_FIELD = 'field_home_country';
const CACHE_PREFIX = 'trips:';

interface TripsSnapshot {
  uid: string;
  trips: Trip[];
  /** '' when the user has none set, null until the server has answered once. */
  home: string | null;
  /** The device has changes the server doesn't. */
  dirty: boolean;
}

const EMPTY: TripsSnapshot = { uid: '', trips: [], home: null, dirty: false };
const listeners = new Set<() => void>();

const readCache = (uid: string): TripsSnapshot => {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_PREFIX + uid) || 'null');
    if (cached && Array.isArray(cached.trips)) {
      return { uid, trips: cached.trips, home: cached.home ?? null, dirty: !!cached.dirty };
    }
  } catch {
    // Corrupt cache: the server copy is loaded next.
  }
  return { ...EMPTY, uid };
};

const loadInitial = () => {
  const session = getSession();
  return session ? readCache(session.uid) : EMPTY;
};

let snapshot: TripsSnapshot = loadInitial();

const publish = (next: TripsSnapshot) => {
  snapshot = next;
  if (next.uid) {
    const { trips, home, dirty } = next;
    localStorage.setItem(CACHE_PREFIX + next.uid, JSON.stringify({ trips, home, dirty }));
  }
  listeners.forEach((listener) => listener());
};

// Unsent changes stay for the next login, like the offline queue does.
registerTripsLogout(() => {
  if (snapshot.uid && !snapshot.dirty) localStorage.removeItem(CACHE_PREFIX + snapshot.uid);
  snapshot = EMPTY;
  listeners.forEach((listener) => listener());
});

const userRequest = async (method: 'GET' | 'PATCH', body?: unknown): Promise<any> => {
  const session = getSession();
  if (!session) throw new Error('Not signed in');
  const options: RequestInit = {
    method,
    headers: new Headers({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'JWT-Authorization': `Bearer ${session.token}`,
    }),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
  const response = await fetch(`${ROOT_URL}/user/${session.uid}?_format=json`, options);
  if (!response.ok) {
    await checkAndHandleAuthError(response, options);
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
};

const sync = async () => {
  const session = getSession();
  if (!session) return;
  const { uid } = session;
  if (snapshot.uid !== uid) publish(readCache(uid));
  if (!navigator.onLine) return;

  const user = await userRequest('GET');
  if (getSession()?.uid !== uid) return;

  const home: string = user?.[HOME_COUNTRY_FIELD]?.[0]?.value || '';
  const stored: string = user?.[TRIPS_FIELD]?.[0]?.value || '';
  const aad = aadFor(uid, 'trips');
  const key = await getCryptoKey();
  if (isEncryptedText(stored) && !key) {
    publish({ ...snapshot, home });
    return;
  }
  // Unreadable or unknown text throws here, so it is never replaced.
  const remote = parseTrips(
    isEncryptedText(stored) ? await decryptText(key as CryptoKey, stored, aad) : stored
  );

  const merged = mergeTrips(remote, snapshot.trips);
  const text = tripsText(merged);
  const dirty = merged.length > 0 && text !== tripsText(mergeTrips(remote, []));
  publish({ uid, trips: merged, home, dirty });

  // The status comes from the same answer: another device may have locked the account.
  const status = parseStatus(user?.field_encryption_status?.[0]?.value) ?? 'off';
  // Readable trips on a locked account: a device saved them just as another one was locking it.
  const exposed = status === 'on' && !!stored && !isEncryptedText(stored);
  if (!dirty && !exposed) return;
  if (isMigrationActive() || (status !== 'off' && status !== 'on') || (status === 'on' && !key)) {
    return;
  }
  const value = status === 'on' ? await encryptText(key as CryptoKey, text, aad) : text;
  await userRequest('PATCH', { [TRIPS_FIELD]: [{ value }] });
  // A change made while this was being sent goes out with the next round.
  if (snapshot.uid === uid && tripsText(snapshot.trips) === text) {
    publish({ ...snapshot, dirty: false });
  }
};

let queue: Promise<void> = Promise.resolve();

/** Loads trips and sends local changes. One at a time, and quiet when offline. */
export const refreshTrips = (): Promise<void> => {
  queue = queue.then(sync).catch((error) => console.warn("Trips weren't synced", error));
  return queue;
};

export const saveTrip = (trip: Trip) => {
  publish({
    ...snapshot,
    uid: snapshot.uid || getSession()?.uid || '',
    trips: mergeTrips(snapshot.trips, [{ ...trip, updated: Date.now() }]),
    dirty: true,
  });
  refreshTrips();
};

export const deleteTrip = (trip: Trip) => saveTrip({ ...trip, deleted: true });

export const saveHomeCountry = async (cc: string) => {
  await userRequest('PATCH', { [HOME_COUNTRY_FIELD]: cc ? [{ value: cc }] : [] });
  publish({ ...snapshot, home: cc });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useTrips = (): TripsSnapshot => useSyncExternalStore(subscribe, () => snapshot);
