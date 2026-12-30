import React, { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { useNotification } from '../../context';
import { notificationType } from '../../utils/constants';
import { countryName, countryOptions } from '../../location/geo';
import { saveHomeCountry, useTrips } from '../../trips/store';
import {
  getAutoLocation,
  getManualLocation,
  isPermissionDenied,
  locate,
  setAutoLocation,
  setManualLocation,
} from '../../location/position';
import ProfileSection, { ProfileSwitch } from './ProfileSection';

const LocationSettings = () => {
  const showNotification = useNotification();
  const countries = useMemo(countryOptions, []);
  const [auto, setAuto] = useState(() => getAutoLocation() === true);
  const [manual, setManual] = useState(getManualLocation);
  // Stays disabled until the server answers: saving over an unknown value would be a guess.
  const { home } = useTrips();
  const [saving, setSaving] = useState<string | null>(null);

  const toggleAuto = async (enabled: boolean) => {
    setAutoLocation(enabled);
    setAuto(enabled);
    if (!enabled) return;
    try {
      // Brings up the browser prompt here, and downloads the country and city lists.
      await locate();
    } catch (error) {
      if (isPermissionDenied(error)) {
        setAutoLocation(false);
        setAuto(false);
        showNotification(
          'Location is blocked for this site. Allow it in your browser settings.',
          notificationType.ERROR
        );
      }
    }
  };

  const changeHome = async (cc: string) => {
    setSaving(cc);
    try {
      await saveHomeCountry(cc);
      showNotification('Home country saved.', notificationType.SUCCESS);
    } catch {
      showNotification("Couldn't save your home country. Try again.", notificationType.ERROR);
    }
    setSaving(null);
  };

  const summary = [home ? countryName(home) : '', auto ? 'Automatic' : manual ? 'By hand' : 'Off']
    .filter(Boolean)
    .join(' · ');

  return (
    <ProfileSection id="location" icon={<MapPin size={16} />} title="Location" summary={summary}>
      <div className="ai-settings">
        <label className="ai-settings__row">
          <span>Home country</span>
          <select
            className="ai-settings__select location-settings__home"
            value={saving ?? home ?? ''}
            disabled={home === null || saving !== null}
            onChange={(event) => changeHome(event.target.value)}
          >
            <option value="">Not set</option>
            {countries.map((country) => (
              <option key={country.cc} value={country.cc}>
                {country.name}
              </option>
            ))}
          </select>
        </label>

        <div className="ai-settings__row">
          <div className="ai-settings__copy">
            <span id="location-auto-label">Add location automatically</span>
            <span className="ai-settings__status">
              New items dated today get your current place. Only on this device.
            </span>
          </div>
          <ProfileSwitch checked={auto} labelledBy="location-auto-label" onChange={toggleAuto} />
        </div>

        <div className="ai-settings__row">
          <div className="ai-settings__copy">
            <span id="location-manual-label">Always show the location field</span>
            <span className="ai-settings__status">
              Lets you pick the country and city by hand, even with automatic location off.
            </span>
          </div>
          <ProfileSwitch
            checked={manual}
            labelledBy="location-manual-label"
            onChange={(checked) => {
              setManualLocation(checked);
              setManual(checked);
            }}
          />
        </div>

        <p className="ai-settings__hint">
          The country and city are worked out on this device. Your location is saved with the item, and
          encrypted if your data is locked. City data:{' '}
          <a href="https://www.geonames.org" target="_blank" rel="noopener noreferrer">
            GeoNames
          </a>
          .
        </p>
      </div>
    </ProfileSection>
  );
};

export default LocationSettings;
