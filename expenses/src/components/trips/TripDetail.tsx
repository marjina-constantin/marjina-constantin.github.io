import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  Edit,
  ListChecks,
  MapPin,
  Luggage,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useAuthDispatch, useAuthState, useData, useNotification } from '../../context';
import { AuthState } from '../../types/types';
import { categories, notificationType } from '../../utils/constants';
import { deleteNode, fetchData, formatNumber } from '../../utils/utils';
import { countryName } from '../../location/geo';
import {
  Trip,
  dayOf,
  hasSpendRange,
  localToday,
  periodLabel,
  spendEnd,
  spendStart,
  tripStats,
} from '../../trips/model';
import { deleteTrip } from '../../trips/store';
import ConfirmDeleteModal from '../ui/ConfirmDeleteModal';
import Modal from '../ui/Modal';
import StatCard from '../ui/StatCard';
import TransactionForm from '../transactions/TransactionForm';
import TransactionList from '../transactions/TransactionList';
import TripBudget from './TripBudget';
import TripForm from './TripForm';
import TripPicker from './TripPicker';

const TripMap = React.lazy(() => import('./TripMap'));

interface TripDetailProps {
  trip: Trip;
  onBack: () => void;
  /** Right after a past trip is created, its expenses are chosen first. */
  pickFirst: boolean;
}

const TripDetail = ({ trip, onBack, pickFirst }: TripDetailProps) => {
  const { token } = useAuthState() as AuthState;
  const dispatch = useAuthDispatch();
  const { data, dataDispatch } = useData();
  const showNotification = useNotification();
  const [modal, setModal] = useState<'edit' | 'pick' | 'delete' | null>(pickFirst ? 'pick' : null);
  const [editId, setEditId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const visibleRaw = useMemo(
    () => (data.raw || []).filter((item) => !hiddenIds.includes(item.id)),
    [data.raw, hiddenIds]
  );
  const stats = useMemo(() => tripStats(visibleRaw, trip), [visibleRaw, trip]);
  const editItem = (data.raw || []).find((item) => item.id === editId);
  const deleteItem = (data.raw || []).find((item) => item.id === deleteId);
  const started = trip.start <= localToday();
  const places = [...stats.countries.map(countryName), ...stats.cities].join(' · ');
  const points = useMemo(
    () =>
      stats.items
        .filter((item) => item.loc?.lat !== undefined && item.loc?.lng !== undefined)
        .sort((a, b) => dayOf(a).localeCompare(dayOf(b)))
        .map((item) => ({
          id: item.id,
          lat: item.loc!.lat as number,
          lng: item.loc!.lng as number,
        })),
    [stats.items]
  );

  useEffect(() => {
    const live = new Set((data.raw || []).map((item) => item.id));
    setHiddenIds((ids) => {
      const next = ids.filter((id) => live.has(id));
      return next.length === ids.length ? ids : next;
    });
  }, [data.raw]);
  const close = () => setModal(null);

  // The list animates removed expenses, so it only gets the ones from this trip.
  const changedItems = useMemo(
    () =>
      Object.fromEntries(
        Object.entries((data.changedItems || {}) as Record<string, any>).filter(
          ([, change]) => change.type !== 'removed' || change.data?.loc?.trip === trip.id
        )
      ),
    [data.changedItems, trip.id]
  );

  const refresh = () =>
    fetchData(token, dataDispatch, dispatch, data.category as string, data.textFilter as string);

  const confirmDelete = () => {
    if (!deleteId) return;
    const id = deleteId;
    setDeleting(true);
    setHiddenIds((current) => (current.includes(id) ? current : [...current, id]));
    deleteNode(id, token, (response: Response) => {
      setDeleting(false);
      setDeleteId(null);
      if (response.ok) {
        showNotification('Expense deleted.', notificationType.SUCCESS);
        refresh();
      } else {
        setHiddenIds((current) => current.filter((itemId) => itemId !== id));
        showNotification("Couldn't delete this expense. Try again.", notificationType.ERROR);
      }
    });
  };

  return (
    <>
      <div className="trip-top">
        <button type="button" className="trip-back" onClick={onBack}>
          <ChevronLeft size={16} aria-hidden />
          All trips
        </button>
      </div>

      <div className="trip-section">
        <div className="trip-card trip-hero">
          <div className="trip-hero__top">
            <span className="trip-tile trip-tile--accent">
              <Luggage size={18} strokeWidth={1.75} aria-hidden />
            </span>
            <h2>{trip.name}</h2>
            <button
              type="button"
              className="trip-icon-btn"
              onClick={() => setModal('edit')}
              aria-label="Edit trip"
              title="Edit trip"
            >
              <Edit size={18} />
            </button>
            <button
              type="button"
              className="trip-icon-btn trip-icon-btn--delete"
              onClick={() => setModal('delete')}
              aria-label="Delete trip"
              title="Delete trip"
            >
              <Trash2 size={18} />
            </button>
          </div>
          <div className="trip-hero__line">
            <CalendarDays size={15} aria-hidden />
            <span>
              {periodLabel(trip.start, trip.end)} · {stats.days} {stats.days === 1 ? 'day' : 'days'}
            </span>
          </div>
          {hasSpendRange(trip) && (
            <div className="trip-hero__line">
              <Wallet size={15} aria-hidden />
              <span>Expenses {periodLabel(spendStart(trip), spendEnd(trip))}</span>
            </div>
          )}
          {places && (
            <div className="trip-hero__line">
              <MapPin size={15} aria-hidden />
              <span>{places}</span>
            </div>
          )}
          <TripBudget total={stats.total} budget={trip.budget} />
        </div>
      </div>

      {(stats.countries.length > 0 || points.length > 0) && (
        <div className="trip-section trip-section--map">
          <Suspense fallback={<div className="trip-map trip-map--compact trip-map--pending" />}>
            <TripMap countries={stats.countries} points={points} route compact modes={['map']} />
          </Suspense>
        </div>
      )}

      <div className="stats-grid">
        <StatCard icon={<Wallet />} value={stats.total} label="Spent" />
        {started && <StatCard icon={<TrendingUp />} value={stats.perDay} label="Per day" />}
      </div>

      <div className="trip-section trip-section--list">
        <h3>Expenses{stats.items.length > 0 && ` (${stats.items.length})`}</h3>
        <button type="button" className="trip-choose" onClick={() => setModal('pick')}>
          <ListChecks size={15} aria-hidden />
          Add or remove
        </button>
      </div>
      {stats.items.length > 0 ? (
        <TransactionList
          transactions={stats.items}
          categoryLabels={categories}
          onEdit={setEditId}
          onDelete={setDeleteId}
          changedItems={changedItems}
          handleClearChangedItem={(id: string) => dataDispatch({ type: 'CLEAR_CHANGED_ITEM', id })}
          sortable={false}
          showPlace
        />
      ) : (
        <p className="trip-empty">No expenses in this trip yet.</p>
      )}

      <Modal show={!!modal} onClose={close}>
        {modal === 'edit' && <TripForm title="Edit trip" initial={trip} onSaved={close} />}
        {modal === 'pick' && <TripPicker trip={trip} onDone={close} />}
        {modal === 'delete' && (
          <div className="confirm-delete">
            <h3>Delete this trip?</h3>
            <div className="confirm-delete__entry">
              <span className="trip-tile trip-tile--accent">
                <Luggage size={18} strokeWidth={1.75} aria-hidden />
              </span>
              <div className="confirm-delete__description">{trip.name}</div>
              <div className="confirm-delete__amount">{formatNumber(stats.total)}</div>
            </div>
            <p className="trip-delete-note">Its expenses stay in your list.</p>
            <button
              type="button"
              className="confirm-delete__confirm"
              onClick={() => {
                deleteTrip(trip);
                onBack();
              }}
            >
              <Trash2 size={18} strokeWidth={1.75} aria-hidden />
              Delete
            </button>
          </div>
        )}
      </Modal>
      <ConfirmDeleteModal
        show={!!deleteItem}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDelete}
        isSubmitting={deleting}
        itemLabel="expense"
        preview={
          deleteItem && {
            date: deleteItem.dt,
            description: deleteItem.dsc,
            amount: deleteItem.sum,
          }
        }
      />
      <Modal show={!!editItem} onClose={() => setEditId(null)}>
        {editItem && (
          <TransactionForm
            key={editItem.id}
            formType="edit"
            values={{
              nid: editItem.id,
              field_date: editItem.dt,
              field_amount: editItem.sum,
              field_category: editItem.cat,
              field_description: editItem.dsc,
              loc: editItem.loc,
            }}
            onSuccess={() => {
              setEditId(null);
              refresh();
            }}
          />
        )}
      </Modal>
    </>
  );
};

export default TripDetail;
