import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { countryName, countryOptions } from '../../location/geo';
import { Trip, localToday, newTripId, suggestTripName, visibleTrips } from '../../trips/model';
import { saveTrip, useTrips } from '../../trips/store';

interface TripFormProps {
  title: string;
  submitLabel?: string;
  initial?: Partial<Trip>;
  onSaved: (trip: Trip) => void;
}

const TripForm = ({ title, submitLabel = 'Save trip', initial = {}, onSaved }: TripFormProps) => {
  const { trips } = useTrips();
  const options = useMemo(countryOptions, []);
  const [countries, setCountries] = useState<string[]>(initial.countries ?? []);
  const [start, setStart] = useState(initial.start ?? localToday());
  const [end, setEnd] = useState(initial.end ?? '');
  const [budget, setBudget] = useState(initial.budget ? String(initial.budget) : '');
  // Follows the country and year until the user types a name.
  const [typedName, setTypedName] = useState<string | undefined>(initial.name);
  const [error, setError] = useState('');
  const name = typedName ?? (countries.length ? suggestTripName(countries[0], start) : '');

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError('Give the trip a name.');
    if (end && end < start) return setError('The trip ends before it starts.');
    const open = visibleTrips(trips).find((trip) => !trip.end && trip.id !== initial.id);
    if (!end && open) return setError(`"${open.name}" is still going. End it first, or set an end date.`);

    const amount = parseFloat(budget);
    const trip: Trip = {
      id: initial.id ?? newTripId(),
      name: name.trim(),
      countries,
      start,
      end: end || null,
      ...(amount > 0 ? { budget: amount } : {}),
      updated: 0,
    };
    saveTrip(trip);
    onSaved(trip);
  };

  return (
    <form className="add-transaction trip-form" onSubmit={submit}>
      <h2>{title}</h2>
      <label className="trip-form__label">
        Name
        <input
          type="text"
          value={name}
          maxLength={80}
          placeholder="Romania 2027"
          onChange={(event) => setTypedName(event.target.value)}
        />
      </label>
      <label className="trip-form__label" htmlFor="trip-country">
        Countries
      </label>
      {countries.length > 0 && (
        <div className="trip-form__countries">
          {countries.map((cc) => (
            <button
              key={cc}
              type="button"
              className="filters__tag trip-chips__chip"
              aria-label={`Remove ${countryName(cc)}`}
              onClick={() => setCountries(countries.filter((other) => other !== cc))}
            >
              <span>{countryName(cc)}</span>
              <X size={13} aria-hidden />
            </button>
          ))}
        </div>
      )}
      <select
        id="trip-country"
        value=""
        onChange={(event) => setCountries([...countries, event.target.value])}
      >
        <option value="">Add a country</option>
        {options
          .filter((country) => !countries.includes(country.cc))
          .map((country) => (
            <option key={country.cc} value={country.cc}>
              {country.name}
            </option>
          ))}
      </select>
      <label className="trip-form__label">
        First day
        <input
          type="date"
          required
          value={start}
          onChange={(event) => setStart(event.target.value)}
        />
      </label>
      <label className="trip-form__label">
        Last day
        <input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
      </label>
      <p className="trip-form__hint">Leave it empty if you don't know yet.</p>
      <label className="trip-form__label">
        Budget (optional)
        <input
          type="number"
          min="0"
          step="any"
          inputMode="decimal"
          value={budget}
          onChange={(event) => setBudget(event.target.value)}
        />
      </label>
      {error && (
        <p className="trip-form__error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button w-100">
        {submitLabel}
      </button>
    </form>
  );
};

export default TripForm;
