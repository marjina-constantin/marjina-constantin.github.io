import React, { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, Globe, Luggage, MapPin, Plus } from 'lucide-react';
import { useDataFetcher } from '../../hooks/useDataFetcher';
import { formatNumber } from '../../utils/utils';
import { countryName } from '../../location/geo';
import {
  Trip,
  coversDay,
  localToday,
  periodLabel,
  suggestPeriods,
  tripStats,
  visibleTrips,
} from '../../trips/model';
import { travelWorld } from '../../trips/world';
import { useTrips } from '../../trips/store';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import Modal from '../../components/ui/Modal';
import StatCard from '../../components/ui/StatCard';
import TripDetail from '../../components/trips/TripDetail';
import TripForm from '../../components/trips/TripForm';

const TripMap = React.lazy(() => import('../../components/trips/TripMap'));

const IGNORED_KEY = 'tripPeriodsIgnored';

const readIgnored = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(IGNORED_KEY) || '[]');
  } catch {
    return [];
  }
};

const Trips = () => {
  const { data, noData, loading } = useDataFetcher();
  const { trips, home } = useTrips();
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState<Partial<Trip> | null>(null);
  const [created, setCreated] = useState('');
  const [ignored, setIgnored] = useState(readIgnored);

  const today = localToday();
  const list = useMemo(
    () => visibleTrips(trips).map((trip) => ({ trip, stats: tripStats(data.raw || [], trip) })),
    [trips, data.raw]
  );
  const periods = useMemo(
    () => suggestPeriods(data.raw || [], trips).filter(({ start }) => !ignored.includes(start)),
    [data.raw, trips, ignored]
  );
  const world = useMemo(
    () => travelWorld(data.raw || [], trips, home),
    [data.raw, trips, home]
  );

  const ignore = (start: string) => {
    const next = [...ignored, start];
    localStorage.setItem(IGNORED_KEY, JSON.stringify(next));
    setIgnored(next);
  };

  if (loading || noData) return <PageLoader />;

  const selected = list.find(({ trip }) => trip.id === params.get('trip'))?.trip;
  if (selected) {
    return (
      <TripDetail
        key={selected.id}
        trip={selected}
        pickFirst={created === selected.id}
        onBack={() => {
          setCreated('');
          setParams({});
        }}
      />
    );
  }

  const started = list.filter(({ trip }) => trip.start <= today);

  return (
    <>
      <h2 className="page-title">Trips</h2>
      {started.length > 0 && (
        <>
          <div className="trip-section trip-section--map">
            <Suspense fallback={<div className="trip-map trip-map--pending" />}>
              <TripMap countries={world.countries} points={world.points} />
            </Suspense>
          </div>
          <div className="stats-grid">
            <StatCard icon={<Luggage />} value={started.length} label="Trips" />
            <StatCard
              icon={<CalendarDays />}
              value={started.reduce((sum, { stats }) => sum + stats.days, 0)}
              label="Days"
            />
            <StatCard icon={<Globe />} value={world.countries.length} label="Countries" />
            <StatCard icon={<MapPin />} value={world.cities.length} label="Cities" />
          </div>
        </>
      )}

      {list.length > 0 ? (
        <div className="trip-section">
          <h3>Your trips</h3>
          {list.map(({ trip, stats }) => (
            <button
              key={trip.id}
              type="button"
              className={`trip-card${coversDay(trip, today) ? ' is-active' : ''}`}
              onClick={() => setParams({ trip: trip.id })}
            >
              <div className="trip-card__top">
                <Luggage size={18} aria-hidden />
                <span className="trip-card__name">{trip.name}</span>
                <span className="trip-card__total hideable-amount">{formatNumber(stats.total)}</span>
              </div>
              <div className="trip-card__meta">
                {[periodLabel(trip.start, trip.end), ...stats.countries.map(countryName)].join(' · ')}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <p className="trip-empty">
          No trips yet. Add one, past or planned, and choose which expenses belong to it.
        </p>
      )}

      {periods.length > 0 && (
        <div className="trip-section">
          <h3>Were these trips?</h3>
          {periods.map((period) => (
            <div key={period.start} className="trip-card">
              <div>{periodLabel(period.start, period.end)}</div>
              <div className="trip-card__meta">{period.count} travel expenses close together</div>
              <div className="trip-card__actions">
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => setDraft({ start: period.start, end: period.end })}
                >
                  Create a trip
                </button>
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => ignore(period.start)}
                >
                  No
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        className="page-add-btn"
        onClick={() => setDraft({})}
        aria-label="Add trip"
        title="Add trip"
      >
        <Plus size={20} strokeWidth={2.25} />
      </button>
      <Modal show={!!draft} onClose={() => setDraft(null)}>
        {draft && (
          <TripForm
            title="New trip"
            initial={draft}
            onSaved={(trip) => {
              setDraft(null);
              if (trip.start < today) setCreated(trip.id);
              setParams({ trip: trip.id });
            }}
          />
        )}
      </Modal>
    </>
  );
};

export default Trips;
