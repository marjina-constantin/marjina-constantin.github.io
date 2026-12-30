import React, { useState } from 'react';
import { useAuthDispatch, useAuthState, useData, useNotification } from '../../context';
import { AuthState } from '../../types/types';
import { monthNames, notificationType } from '../../utils/constants';
import { fetchData, formatNumber, getCategory } from '../../utils/utils';
import { getCategoryIcon, getCategoryTint } from '../../utils/categoryIcons';
import { assignToTrip } from '../../trips/assign';
import { Trip, tripCandidates } from '../../trips/model';
import { useTrips } from '../../trips/store';
import HashtagText from '../ui/HashtagText';
import PlaceLine from '../location/PlaceLine';
import { ButtonSpinner } from '../ui/LoadingSpinner';

/** Chooses which expenses belong to a trip. Nothing changes until it is saved. */
const TripPicker = ({ trip, onDone }: { trip: Trip; onDone: () => void }) => {
  const { token } = useAuthState() as AuthState;
  const dispatch = useAuthDispatch();
  const { data, dataDispatch } = useData();
  const { trips } = useTrips();
  const showNotification = useNotification();
  // Fixed while open, so a background sync doesn't move rows or undo ticks.
  const [candidates] = useState(() => tripCandidates(data.raw || [], trip, trips));
  const [picked, setPicked] = useState(
    () => new Set(candidates.filter((entry) => entry.checked).map((entry) => entry.item.id))
  );
  const [saving, setSaving] = useState(false);

  const chosen = candidates.filter(({ item }) => picked.has(item.id));
  const total = chosen.reduce((sum, { item }) => sum + (parseFloat(item.sum) || 0), 0);
  const all = chosen.length === candidates.length;

  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };

  const save = async () => {
    const changes = candidates
      .map(({ item }) => ({
        id: item.id,
        inTrip: picked.has(item.id),
        was: item.loc?.trip === trip.id,
      }))
      .filter((change) => change.inTrip !== change.was);
    if (!changes.length) return onDone();

    setSaving(true);
    try {
      await assignToTrip(trip, changes, token);
      showNotification('Trip expenses saved.', notificationType.SUCCESS);
      onDone();
    } catch (error) {
      showNotification((error as Error).message, notificationType.ERROR);
      setSaving(false);
    }
    // Also after a failure: the ones before it were saved.
    fetchData(token, dataDispatch, dispatch, data.category as string, data.textFilter as string);
  };

  return (
    <div className="trip-picker">
      <h2>Add or remove</h2>
      <p className="trip-picker__trip">{trip.name}</p>
      {candidates.length ? (
        <>
          <div className="trip-picker__summary">
            <span>
              {chosen.length} of {candidates.length}
              {chosen.length > 0 && (
                <>
                  {' · '}
                  <span className="hideable-amount">{formatNumber(total)}</span>
                </>
              )}
            </span>
            <button
              type="button"
              className="trip-picker__toggle"
              onClick={() =>
                setPicked(new Set(all ? [] : candidates.map((entry) => entry.item.id)))
              }
            >
              {all ? 'Clear all' : 'Select all'}
            </button>
          </div>
          <div className="transaction-list-component trip-picker__list">
            {candidates.map(({ item }) => {
              const selected = picked.has(item.id);
              const date = new Date(item.dt);
              const Icon = getCategoryIcon(item.cat);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`transaction-list-item${selected ? ' is-picked' : ''}`}
                  aria-pressed={selected}
                  onClick={() => toggle(item.id)}
                >
                  <div className="transaction-date-box">
                    <div className="date-day">{date.getDate()}</div>
                    <div className="date-month">
                      {monthNames[date.getMonth()].substring(0, 3).toUpperCase()}
                    </div>
                  </div>
                  <span
                    className="transaction-category-box"
                    style={{ '--category-tint': getCategoryTint(item.cat) } as React.CSSProperties}
                  >
                    <Icon className="category-icon" size={18} strokeWidth={1.75} aria-hidden />
                  </span>
                  <div className="transaction-content">
                    <div className="transaction-name">
                      {item.dsc ? (
                        <HashtagText text={item.dsc} />
                      ) : (
                        getCategory[item.cat || ''] || 'No description'
                      )}
                    </div>
                    <PlaceLine location={item.loc} />
                  </div>
                  <div className="transaction-price hideable-amount">{formatNumber(item.sum)}</div>
                </button>
              );
            })}
          </div>
          <button type="button" className="button w-100" disabled={saving} onClick={save}>
            {saving ? <ButtonSpinner /> : 'Save'}
          </button>
        </>
      ) : (
        <p>No expenses in this period.</p>
      )}
    </div>
  );
};

export default TripPicker;
