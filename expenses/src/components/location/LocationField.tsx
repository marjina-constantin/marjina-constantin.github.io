import React, { useEffect, useMemo, useState } from 'react';
import { LocateFixed, Luggage, MapPin, X } from 'lucide-react';
import { ItemLocation } from '../../location/model';
import { City, citiesOf, countryName, countryOptions } from '../../location/geo';
import {
  getAutoLocation,
  getManualLocation,
  setAutoLocation,
} from '../../location/position';
import { ItemLocationState } from '../../location/useItemLocation';

const placeLabel = ({ city, cc, lat, lng }: ItemLocation) =>
  [city, cc && countryName(cc)].filter(Boolean).join(', ') ||
  (lat !== undefined && lng !== undefined ? `${lat.toFixed(4)}, ${lng.toFixed(4)}` : 'Saved place');

interface LocationFieldProps {
  isNew: boolean;
  state: ItemLocationState;
}

/** Trips that cover the date of the expense. Tapping the selected one takes the expense out. */
export const TripChips = ({ state }: { state: ItemLocationState }) => {
  if (!state.tripOptions.length) return null;
  return (
    <div className="location-field trip-chips">
      {state.tripOptions.map((trip) => {
        const selected = state.tripId === trip.id;
        return (
          <button
            key={trip.id}
            type="button"
            className={`filters__tag trip-chips__chip${selected ? ' filters__tag--selected' : ''}`}
            aria-pressed={selected}
            onClick={() => state.chooseTrip(selected ? null : trip.id)}
          >
            <Luggage size={14} aria-hidden />
            <span>{trip.name}</span>
          </button>
        );
      })}
    </div>
  );
};

const LocationField = ({ isNew, state }: LocationFieldProps) => {
  const { location, status, detect, locateNow, choose, isToday } = state;
  const [auto, setAuto] = useState(getAutoLocation);
  const [editing, setEditing] = useState(false);
  const locating = status === 'locating';
  const offer = isNew && auto === null && !getManualLocation();

  if (!location && !auto && !getManualLocation() && !offer) return null;

  const decide = (enabled: boolean) => {
    setAutoLocation(enabled);
    setAuto(enabled);
    if (enabled) detect();
  };

  let label = 'Add location';
  if (location) label = placeLabel(location);
  else if (locating) label = 'Finding location…';
  else if (offer) label = 'Add location automatically';

  return (
    <div className="location-field">
      <div className={`location-field__chip${location ? ' has-place' : ''}`}>
        <button
          type="button"
          className="location-field__main"
          aria-expanded={offer ? undefined : editing}
          onClick={() => (offer && !location ? decide(true) : setEditing(!editing))}
        >
          <MapPin size={15} aria-hidden />
          <span>{label}</span>
        </button>
        {(location || (offer && !locating)) && (
          <button
            type="button"
            className="location-field__clear"
            aria-label={location ? 'Remove location' : 'Not now'}
            onClick={() => {
              setEditing(false);
              if (location) choose(null);
              else decide(false);
            }}
          >
            <X size={14} aria-hidden />
          </button>
        )}
      </div>
      {status === 'blocked' && (
        <p className="location-field__hint">
          Location is blocked for this site. Allow it in your browser settings.
        </p>
      )}
      {status === 'failed' && !location && (
        <p className="location-field__hint">Couldn't find your location. You can add it by hand.</p>
      )}
      {isNew && !isToday && !location && auto && !editing && (
        <p className="location-field__hint">Not added automatically, because the date isn't today.</p>
      )}
      {editing && (
        <LocationEditor
          location={location}
          locating={locating}
          onChange={choose}
          onLocate={async () => {
            const found = await locateNow();
            if (found) {
              choose(found);
              setEditing(false);
            }
          }}
        />
      )}
    </div>
  );
};

interface LocationEditorProps {
  location?: ItemLocation;
  locating: boolean;
  onChange: (location: ItemLocation) => void;
  onLocate: () => void;
}

const LocationEditor = ({ location, locating, onChange, onLocate }: LocationEditorProps) => {
  const countries = useMemo(countryOptions, []);
  const [cities, setCities] = useState<City[]>([]);
  const cc = location?.cc ?? '';

  useEffect(() => {
    let cancelled = false;
    setCities([]);
    if (cc) {
      citiesOf(cc)
        .then((list) => {
          if (!cancelled) setCities(list);
        })
        .catch(() => {
          // Offline before the first download: the city can still be typed.
        });
    }
    return () => {
      cancelled = true;
    };
  }, [cc]);

  const setPlace = (nextCc: string, city: string) => {
    const known = cities.find((item) => item.name.toLowerCase() === city.trim().toLowerCase());
    onChange({
      v: 1,
      ...(known && nextCc === cc ? { lat: known.lat, lng: known.lng } : {}),
      ...(nextCc ? { cc: nextCc } : {}),
      ...(city ? { city } : {}),
      src: 'manual',
    });
  };

  const typed = (location?.city ?? '').toLowerCase();
  const suggestions = cities
    .filter((item) => item.name.toLowerCase().startsWith(typed))
    .slice(0, 50);

  return (
    <div className="location-field__editor">
      <select value={cc} aria-label="Country" onChange={(event) => setPlace(event.target.value, '')}>
        <option value="">Country</option>
        {countries.map((country) => (
          <option key={country.cc} value={country.cc}>
            {country.name}
          </option>
        ))}
      </select>
      <input
        type="text"
        value={location?.city ?? ''}
        placeholder="City"
        aria-label="City"
        list="location-cities"
        autoComplete="off"
        disabled={!cc}
        onChange={(event) => setPlace(cc, event.target.value)}
      />
      <datalist id="location-cities">
        {suggestions.map((item) => (
          <option key={`${item.name}-${item.lat}-${item.lng}`} value={item.name} />
        ))}
      </datalist>
      <button
        type="button"
        className="button-secondary location-field__locate"
        onClick={onLocate}
        disabled={locating}
      >
        <LocateFixed size={15} aria-hidden />
        {locating ? 'Finding location…' : 'Use current location'}
      </button>
    </div>
  );
};

export default LocationField;
