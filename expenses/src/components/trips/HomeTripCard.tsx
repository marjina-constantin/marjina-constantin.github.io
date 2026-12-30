import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Luggage } from 'lucide-react';
import { useNotification } from '../../context';
import { TransactionOrIncomeItem } from '../../types/types';
import { notificationType } from '../../utils/constants';
import { formatNumber } from '../../utils/utils';
import { countryName } from '../../location/geo';
import { locateQuietly, useLastLocation } from '../../location/position';
import { Trip, activeTrip, localToday, tripStats } from '../../trips/model';
import { saveHomeCountry, useTrips } from '../../trips/store';
import Modal from '../ui/Modal';
import TripBudget from './TripBudget';
import TripForm from './TripForm';

const DISMISSED_KEY = 'tripPromptDismissed';

/** The current trip on Home, or a question when the country says a trip starts or ends. */
const HomeTripCard = ({ raw }: { raw?: TransactionOrIncomeItem[] }) => {
  const { trips, home } = useTrips();
  const cc = useLastLocation()?.cc;
  const navigate = useNavigate();
  const showNotification = useNotification();
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED_KEY) || '');
  const [form, setForm] = useState<{ title: string; label: string; initial: Partial<Trip> } | null>(
    null
  );

  const today = localToday();
  const active = activeTrip(trips, today);

  const dismiss = (prompt: string) => {
    localStorage.setItem(DISMISSED_KEY, prompt);
    setDismissed(prompt);
  };

  useEffect(() => {
    locateQuietly();
    const onVisible = () => {
      if (document.visibilityState === 'visible') locateQuietly();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Back home: the next time abroad is a new question.
  useEffect(() => {
    if (home && cc === home && dismissed.startsWith('start:')) dismiss('');
  }, [home, cc, dismissed]);

  const confirmHome = async () => {
    try {
      await saveHomeCountry(cc as string);
      showNotification('Home country saved.', notificationType.SUCCESS);
    } catch {
      showNotification("Couldn't save your home country. Try again.", notificationType.ERROR);
    }
  };

  let content: React.ReactNode = null;
  if (active) {
    const stats = tripStats(raw || [], active);
    const endPrompt = `end:${active.id}:${today}`;
    const backHome =
      !!home &&
      cc === home &&
      active.start < today &&
      active.end !== today &&
      !active.countries.includes(home) &&
      dismissed !== endPrompt;
    content = (
      <div className="trip-card is-active">
        <Link to={`/expenses/trips?trip=${active.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="trip-card__top">
            <Luggage size={18} aria-hidden />
            <span className="trip-card__name">{active.name}</span>
            <span className="trip-card__total hideable-amount">{formatNumber(stats.total)}</span>
          </div>
          <div className="trip-card__meta">
            Day {stats.days} · <span className="hideable-amount">{formatNumber(stats.perDay)}</span> per day
          </div>
          <TripBudget total={stats.total} budget={active.budget} />
        </Link>
        {backHome && (
          <>
            <div className="trip-card__meta">You're back in {countryName(home)}. End this trip?</div>
            <div className="trip-card__actions">
              <button
                type="button"
                className="button"
                onClick={() =>
                  setForm({ title: 'End trip', label: 'End trip', initial: { ...active, end: today } })
                }
              >
                End trip
              </button>
              <button type="button" className="button-secondary" onClick={() => dismiss(endPrompt)}>
                Not yet
              </button>
            </div>
          </>
        )}
      </div>
    );
  } else if (home === '' && cc && dismissed !== 'home') {
    content = (
      <div className="trip-card">
        <div>Is {countryName(cc)} your home country?</div>
        <div className="trip-card__meta">Expenses in other countries can then be grouped into trips.</div>
        <div className="trip-card__actions">
          <button type="button" className="button" onClick={confirmHome}>
            Yes
          </button>
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              dismiss('home');
              navigate('/expenses/user');
            }}
          >
            Choose another
          </button>
        </div>
      </div>
    );
  } else if (home && cc && cc !== home && dismissed !== `start:${cc}`) {
    content = (
      <div className="trip-card">
        <div className="trip-card__top">
          <Luggage size={18} aria-hidden />
          <span className="trip-card__name">You're in {countryName(cc)}. Start a trip?</span>
        </div>
        <div className="trip-card__meta">New expenses will be added to it automatically.</div>
        <div className="trip-card__actions">
          <button
            type="button"
            className="button"
            onClick={() =>
              setForm({ title: 'New trip', label: 'Start trip', initial: { countries: [cc] } })
            }
          >
            Start a trip
          </button>
          <button type="button" className="button-secondary" onClick={() => dismiss(`start:${cc}`)}>
            Not now
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {content && <div className="trip-section">{content}</div>}
      <Modal show={!!form} onClose={() => setForm(null)}>
        {form && (
          <TripForm
            title={form.title}
            submitLabel={form.label}
            initial={form.initial}
            onSaved={() => setForm(null)}
          />
        )}
      </Modal>
    </>
  );
};

export default HomeTripCard;
