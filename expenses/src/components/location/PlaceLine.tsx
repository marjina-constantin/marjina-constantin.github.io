import React from 'react';
import { MapPin } from 'lucide-react';
import { ItemLocation } from '../../location/model';
import { countryName } from '../../location/geo';

export const placeParts = (location?: ItemLocation) => ({
  city: location?.city?.trim() || '',
  country: location?.cc ? countryName(location.cc) : '',
});

/** City, or the country when there is no city. A country that only came from the trip is skipped. */
export const placeLabel = (location?: ItemLocation) => {
  if (!location || location.src === 'trip') return '';
  const { city, country } = placeParts(location);
  return city || country;
};

const PlaceLine = ({ location }: { location?: ItemLocation }) => {
  const label = placeLabel(location);
  if (!label) return null;
  return (
    <span className="transaction-place">
      <MapPin size={12} strokeWidth={2.25} aria-hidden />
      {label}
    </span>
  );
};

export default PlaceLine;
