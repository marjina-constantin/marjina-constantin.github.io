import React, { Suspense, useRef, useMemo, useState, useCallback, useEffect } from 'react';
import { Edit, ExternalLink, MapPin, Trash2, Wallet, ArrowUpCircle, TrendingUp, TrendingDown } from 'lucide-react';
import { formatNumber, getCategory } from '../../utils/utils';
import { getCategoryIcon, getCategoryTint } from '../../utils/categoryIcons';
import { TransactionOrIncomeItem } from '../../types/types';
import StatCard from '../ui/StatCard';
import SortControls from '../ui/SortControls';
import Modal from '../ui/Modal';
import { monthNames } from '../../utils/constants';
import useSwipeActions from '../../hooks/useSwipeActions';
import { useListSort } from '../../hooks/useListSort';
import { useListItems } from '../../hooks/useListItems';
import { useFlipList } from '../../hooks/useFlipList';
import ItemSyncIndicator from '../sync/ItemSyncIndicator';
import HashtagText from '../ui/HashtagText';
import PlaceLine, { placeParts } from '../location/PlaceLine';
import BudgetRings from '../budgets/BudgetRings';
import { hasCoordinates } from '../../location/model';

const PlaceMap = React.lazy(() => import('../location/PlaceMap'));

type PlacePin = {
  lat: number;
  lng: number;
  city: string;
  country: string;
  dt: string;
  dsc: string;
  sum: string;
  cat?: string;
};

interface TransactionListProps {
  transactions: TransactionOrIncomeItem[];
  categoryLabels: Array<{ value: string; label: string }>;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  changedItems?: any;
  handleClearChangedItem?: any;
  /** Shows the month's totals and budgets above the list. Without it, only the list. */
  month?: string;
  total?: number;
  incomeTotals?: { [month: string]: number };
  sortable?: boolean;
  /** City or country under the description, when the item has a place. */
  showPlace?: boolean;
  toolbarExtra?: React.ReactNode;
}

const TransactionList: React.FC<TransactionListProps> = ({
  transactions,
  categoryLabels,
  onEdit,
  onDelete,
  changedItems = {},
  handleClearChangedItem,
  month,
  total,
  incomeTotals,
  sortable = true,
  showPlace = false,
  toolbarExtra,
}) => {
  const listRef = useRef<HTMLDivElement>(null);
  const [categoryTipId, setCategoryTipId] = useState<string | null>(null);
  const [mapPin, setMapPin] = useState<PlacePin | null>(null);
  const tipTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { handleTouchStart, handleTouchMove, handleTouchEnd, deleteVisible, editVisible, swipedItemId } = useSwipeActions();

  const allItems = useListItems(transactions, changedItems, handleClearChangedItem, 'transaction');
  const { sortField, sortDirection, handleSort, sortedItems } = useListSort(allItems);
  const orderKey = useMemo(() => sortedItems.map((i) => i.id).join('|'), [sortedItems]);
  useFlipList(listRef, orderKey, `${sortField}:${sortDirection}`);

  useEffect(() => {
    return () => {
      if (tipTimeoutRef.current) clearTimeout(tipTimeoutRef.current);
    };
  }, []);

  const getCategoryLabel = (catValue: string | undefined) => {
    if (!catValue) return '';
    const category = categoryLabels.find((cat) => cat.value === catValue);
    return category?.label || getCategory[catValue] || '';
  };

  const showCategoryTip = useCallback((id: string) => {
    if (tipTimeoutRef.current) clearTimeout(tipTimeoutRef.current);
    setCategoryTipId(id);
    tipTimeoutRef.current = setTimeout(() => setCategoryTipId(null), 1400);
  }, []);

  const income = useMemo(
    () => (incomeTotals && month ? incomeTotals[month] : -1),
    [incomeTotals, month]
  );
  const profit = useMemo(
    () => (income > 0 && total ? parseFloat((income - total).toFixed(2)) : 0),
    [income, total]
  );
  const pinDate = mapPin ? new Date(mapPin.dt) : null;
  const PinCategoryIcon = mapPin ? getCategoryIcon(mapPin.cat) : null;
  const pinCategoryLabel = mapPin ? getCategoryLabel(mapPin.cat) : '';

  return (
    <>
      {/* Stats Cards */}
      {month && <div className="stats-grid">
        <StatCard
          icon={<Wallet />}
          value={total || 0}
          label="Spent"
        />
        {income > 0 && (
          <StatCard
            icon={<ArrowUpCircle />}
            value={income}
            label="Income"
          />
        )}
        {income > 0 && (
          <StatCard
            icon={profit >= 0 ? <TrendingUp /> : <TrendingDown />}
            value={profit}
            label="Profit"
          />
        )}
      </div>}

      {month && <BudgetRings monthLabel={month} />}

      {/* Transaction List */}
      <div className="transaction-list-component" ref={listRef}>
        {(sortable || toolbarExtra) && (
          <SortControls
            sortField={sortField}
            sortDirection={sortDirection}
            onSort={handleSort}
            extra={toolbarExtra}
          />
        )}

        {sortedItems.map((transaction) => {
          const changeType = changedItems[transaction.id]?.type;
          const categoryLabel = getCategoryLabel(transaction.cat);
          const CategoryIcon = getCategoryIcon(transaction.cat);
          const categoryTint = getCategoryTint(transaction.cat);
          const date = new Date(transaction.dt);
          const day = date.getDate();
          const monthAbbr = monthNames[date.getMonth()].substring(0, 3).toUpperCase();
          const isThisItemSwiped = swipedItemId === transaction.id;
          const tipVisible = categoryTipId === transaction.id;

          return (
            <div
              key={transaction.id}
              data-flip-id={transaction.id}
              className={`transaction-item-wrapper ${changeType || ''}`}
            >
              {/* Swipe Actions */}
              <div
                className={`swipe-actions-background ${
                  isThisItemSwiped && (deleteVisible || editVisible) ? 'visible' : ''
                }`}
              >
                {isThisItemSwiped && deleteVisible && (
                  <div className="delete-action-bg">
                    <Trash2 size={22} strokeWidth={2.5} />
                  </div>
                )}
                {isThisItemSwiped && editVisible && (
                  <div className="edit-action-bg">
                    <Edit size={22} strokeWidth={2.5} />
                  </div>
                )}
              </div>
              <div
                data-id={transaction.id}
                className="transaction-list-item"
                onTouchStart={(e) => handleTouchStart(e, transaction.id, listRef)}
                onTouchMove={(e) => handleTouchMove(e, listRef)}
                onTouchEnd={(e) => handleTouchEnd(e, listRef, transaction.id, onEdit, onDelete)}
              >
                {/* Date */}
                <div className="transaction-date-box">
                  <div className="date-day">{day}</div>
                  <div className="date-month">{monthAbbr}</div>
                </div>
                {/* Category Icon */}
                <button
                  type="button"
                  className="transaction-category-box"
                  style={{ '--category-tint': categoryTint } as React.CSSProperties}
                  title={categoryLabel}
                  aria-label={categoryLabel || 'Category'}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (categoryLabel) showCategoryTip(transaction.id);
                  }}
                >
                  <CategoryIcon className="category-icon" size={18} strokeWidth={1.75} aria-hidden />
                  {tipVisible && (
                    <span className="transaction-category-tip" role="status">
                      {categoryLabel}
                    </span>
                  )}
                </button>
                {/* Content */}
                <div className="transaction-content">
                  <div className="transaction-name">
                    <HashtagText text={transaction.dsc || ''} />
                    {hasCoordinates(transaction.loc) && (
                      <button
                        type="button"
                        className="transaction-pin"
                        title="Show on map"
                        aria-label="Show on map"
                        onClick={(e) => {
                          e.stopPropagation();
                          const loc = transaction.loc!;
                          const { city, country } = placeParts(loc);
                          setMapPin({
                            lat: loc.lat as number,
                            lng: loc.lng as number,
                            city,
                            country,
                            dt: transaction.dt,
                            dsc: transaction.dsc || '',
                            sum: transaction.sum,
                            cat: transaction.cat,
                          });
                        }}
                        onTouchStart={(e) => e.stopPropagation()}
                      >
                        <MapPin size={16} strokeWidth={2.25} aria-hidden />
                      </button>
                    )}
                    <ItemSyncIndicator itemId={transaction.id} failed={transaction.failed} />
                  </div>
                  {showPlace && <PlaceLine location={transaction.loc} />}
                </div>
                {/* Price */}
                <div className="transaction-price">{formatNumber(transaction.sum)}</div>
                {/* Desktop Action Buttons */}
                <div className="transaction-actions-desktop">
                  <button
                    className="transaction-action-btn transaction-action-btn--edit"
                    onClick={() => onEdit(transaction.id)}
                    aria-label="Edit expense"
                  >
                    <Edit size={18} />
                  </button>
                  <button
                    className="transaction-action-btn transaction-action-btn--delete"
                    onClick={() => onDelete(transaction.id)}
                    aria-label="Delete expense"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Modal show={Boolean(mapPin)} onClose={() => setMapPin(null)}>
        {mapPin && (
          <div className="place-sheet">
            {mapPin.city && mapPin.country ? (
              <p className="place-sheet__country">{mapPin.country}</p>
            ) : null}
            <h2>{mapPin.city || mapPin.country || 'Place'}</h2>
            {pinDate && PinCategoryIcon && (
              <div className="place-sheet__entry">
                <div className="place-sheet__date">
                  <span className="place-sheet__day">{pinDate.getDate()}</span>
                  <span className="place-sheet__month">
                    {monthNames[pinDate.getMonth()].substring(0, 3).toUpperCase()}
                  </span>
                </div>
                <span
                  className="place-sheet__cat"
                  style={{ '--category-tint': getCategoryTint(mapPin.cat) } as React.CSSProperties}
                  title={pinCategoryLabel}
                >
                  <PinCategoryIcon className="category-icon" size={16} strokeWidth={1.75} aria-hidden />
                </span>
                <div className="place-sheet__dsc">
                  {mapPin.dsc.trim() ? (
                    <HashtagText text={mapPin.dsc} />
                  ) : (
                    pinCategoryLabel || 'No description'
                  )}
                </div>
                <div className="place-sheet__sum">{formatNumber(mapPin.sum)}</div>
              </div>
            )}
            <Suspense fallback={<div className="trip-map trip-map--heat trip-map--place trip-map--pending" />}>
              <PlaceMap lat={mapPin.lat} lng={mapPin.lng} />
            </Suspense>
            <a
              className="place-sheet__maps"
              href={`https://www.google.com/maps?q=${mapPin.lat},${mapPin.lng}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open in Google Maps
              <ExternalLink size={14} strokeWidth={2.25} aria-hidden />
            </a>
          </div>
        )}
      </Modal>
    </>
  );
};

export default React.memo(TransactionList);
