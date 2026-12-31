import React, { Suspense, useLayoutEffect, useState, useMemo, useRef } from 'react';
import { useNotification } from '../../context';
import { deleteNode, fetchData } from '../../utils/utils';
import Modal from '../../components/ui/Modal';
import ConfirmDeleteModal from '../../components/ui/ConfirmDeleteModal';
import TransactionForm from '../../components/transactions/TransactionForm';
import TransactionList from '../../components/transactions/TransactionList';
import Filters from '../../components/transactions/Filters';
import HomeTripCard from '../../components/trips/HomeTripCard';
import { notificationType, categories } from '../../utils/constants';
import { ChevronLeft, ChevronRight, List, Map, Plus } from 'lucide-react';
import { TransactionOrIncomeItem } from '../../types/types';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import { useDataFetcher } from '../../hooks/useDataFetcher';
import { homeMonthIndex } from '../../budgets/model';
import { hasCoordinates, inMapView, MapViewBox } from '../../location/model';

const SpendHeat = React.lazy(() => import('../../components/charts/SpendHeat'));

const Home = () => {
  const showNotification = useNotification();
  const { data, dataDispatch, token, dispatch, noData, loading } = useDataFetcher();
  const [showDeleteModal, setShowDeleteModal] = useState<string | false>(false);
  const [showFormModal, setShowFormModal] = useState(false);
  const [isNewModal, setIsNewModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [homeView, setHomeView] = useState<'list' | 'map'>('list');
  const [mapOpened, setMapOpened] = useState(false);
  const [mapView, setMapView] = useState<MapViewBox | null>(null);

  const items = data.filtered || data;
  const hasGroupedData = items.groupedData && Object.keys(items.groupedData).length > 0;

  const [focusedItem, setFocusedItem] = useState({});

  const handleClearChangedItem = (id: string) => {
    dataDispatch({ type: 'CLEAR_CHANGED_ITEM', id });
  };

  const months = useMemo(
    () => items.groupedData ? Object.keys(items.groupedData) : [],
    [items.groupedData]
  );
  const isFiltered = !!data.filtered;
  const filterKey = `${data.category ?? ''}|${data.textFilter ?? ''}|${data.tripFilter ?? ''}`;
  const [currentMonthIndex, setCurrentMonthIndex] = useState(0);
  const currentMonth = useMemo(
    () => months[currentMonthIndex] ? months[currentMonthIndex] : months[0],
    [months, currentMonthIndex]
  );
  const initialized = useRef(false);
  const prevFilterKey = useRef(filterKey);
  const selectedMonth = useRef<string | undefined>(undefined);

  const monthItems = useMemo(
    () => (items.groupedData?.[currentMonth] || []) as TransactionOrIncomeItem[],
    [items.groupedData, currentMonth]
  );
  const heatItems = useMemo(
    () => monthItems.filter((item) => item.type === 'transaction' && hasCoordinates(item.loc)),
    [monthItems]
  );
  const visibleItems = useMemo(
    () => heatItems.filter((item) => inMapView(item.loc, mapView)),
    [heatItems, mapView]
  );
  const showMap = homeView === 'map';

  const findItem = (id: string) =>
    monthItems.find((item) => item.id === id);

  const handleEdit = (id: string) => {
    const item = findItem(id);
    if (!item) return;
    setFocusedItem({
      nid: item.id,
      field_date: item.dt,
      field_amount: item.sum,
      field_category: item.cat,
      field_description: item.dsc,
      loc: item.loc,
    });
    setIsNewModal(false);
    setShowFormModal(true);
  };

  const handleAdd = () => {
    setIsNewModal(true);
    setShowFormModal(true);
  };

  const confirmDelete = (id: string | false) => {
    if (!id) return;
    setIsSubmitting(true);
    deleteNode(id, token, (response: Response) => {
      setShowDeleteModal(false);
      if (response.ok) {
        showNotification(
          'Expense deleted.',
          notificationType.SUCCESS
        );
        setIsSubmitting(false);
        // Refetch in background - use setTimeout to avoid blocking UI
        setTimeout(() => {
          fetchData(
            token,
            dataDispatch,
            dispatch,
            data.category as string,
            data.textFilter as string
          );
        }, 0);
      } else {
        showNotification('Couldn\'t delete this expense. Try again.', notificationType.ERROR);
        setIsSubmitting(false);
      }
    });
  };

  const goToIndex = (index: number, monthList = months) => {
    setCurrentMonthIndex(index);
    selectedMonth.current = monthList[index];
  };

  // First load / clear filters → current calendar month.
  // Filter applied or changed → last available month in that set (index 0).
  // Do not reuse the old index on a new months list (that shifts by -1).
  useLayoutEffect(() => {
    if (!months.length) return;

    const filterChanged = prevFilterKey.current !== filterKey;
    prevFilterKey.current = filterKey;

    if (!initialized.current || filterChanged) {
      goToIndex(homeMonthIndex(months, isFiltered));
      initialized.current = true;
      return;
    }

    const kept = selectedMonth.current;
    if (kept) {
      const index = months.indexOf(kept);
      if (index >= 0) {
        if (index !== currentMonthIndex) setCurrentMonthIndex(index);
        return;
      }
    }
    goToIndex(0);
  }, [months, filterKey, isFiltered]);

  useLayoutEffect(() => {
    setMapView(null);
  }, [currentMonth, filterKey]);

  const openMap = () => {
    setMapOpened(true);
    setHomeView('map');
  };

  return (
    <div style={{ overflowX: 'hidden', width: '100%' }}>
      <ConfirmDeleteModal
        show={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => confirmDelete(showDeleteModal)}
        isSubmitting={isSubmitting}
        itemLabel="expense"
        preview={(() => {
          if (!showDeleteModal) return undefined;
          const item = findItem(showDeleteModal);
          if (!item) return undefined;
          return { date: item.dt, description: item.dsc, amount: item.sum };
        })()}
      />
      <Modal
        show={showFormModal}
        onClose={(e) => {
          e.preventDefault();
          setShowFormModal(false);
        }}
      >
        <TransactionForm
          key={isNewModal ? 'add' : 'edit'}
          formType={isNewModal ? 'add' : 'edit'}
          values={isNewModal ? null : focusedItem}
          onSuccess={() => {
            setShowFormModal(false);
            // Refetch in background - use setTimeout to avoid blocking UI
            setTimeout(() => {
              fetchData(
                token,
                dataDispatch,
                dispatch,
                data.category,
                data.textFilter
              );
            }, 0);
          }}
        />
      </Modal>
      <h2 className="page-title">{currentMonth || 'Expenses'}</h2>
      <Filters />
      {!isFiltered && !showMap && <HomeTripCard raw={data.raw} />}

      {loading && <PageLoader />}

      {mapOpened && (
        <div className={`home-map${showMap ? ' is-on' : ''}`}>
          {heatItems.length > 0 ? (
            <Suspense fallback={<div className="trip-map trip-map--heat trip-map--home trip-map--pending" />}>
              <SpendHeat items={heatItems} active={showMap} onViewChange={setMapView} />
            </Suspense>
          ) : (
            showMap && <p className="home-map__hint">No expenses with a location this month.</p>
          )}
          {showMap && heatItems.length > 0 && (
            <p className="home-map__hint">
              {visibleItems.length === heatItems.length
                ? `${visibleItems.length} expenses`
                : `${visibleItems.length} of ${heatItems.length} expenses in this area`}
            </p>
          )}
        </div>
      )}

      {!loading && !noData && hasGroupedData && (
        <TransactionList
          transactions={showMap ? visibleItems : monthItems}
          categoryLabels={categories}
          onEdit={handleEdit}
          onDelete={(id) => setShowDeleteModal(id)}
          changedItems={data.changedItems}
          handleClearChangedItem={handleClearChangedItem}
          month={showMap ? undefined : currentMonth}
          total={showMap ? undefined : items.totals?.[currentMonth]}
          incomeTotals={showMap ? undefined : items.incomeTotals}
          showPlace={showMap}
          toolbarExtra={
            <div className="home-view-switch" role="group" aria-label="Home view">
              <button
                type="button"
                className={`sort-button${showMap ? '' : ' active'}`}
                onClick={() => setHomeView('list')}
                aria-label="List"
                title="List"
              >
                <List size={16} strokeWidth={2.1} />
              </button>
              <button
                type="button"
                className={`sort-button${showMap ? ' active' : ''}`}
                onClick={openMap}
                aria-label="Map"
                title="Map"
              >
                <Map size={16} strokeWidth={2.1} />
              </button>
            </div>
          }
        />
      )}

      {!loading && !noData && hasGroupedData && (
        <div className="pager-navigation">
          <button
            disabled={!months[currentMonthIndex + 1]}
            onClick={() => goToIndex(currentMonthIndex + 1)}
          >
            <ChevronLeft />
          </button>
          <button
            disabled={!months[currentMonthIndex - 1]}
            onClick={() => goToIndex(currentMonthIndex - 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
      <button
        type="button"
        className="page-add-btn"
        onClick={handleAdd}
        aria-label="Add expense"
        title="Add expense"
      >
        <Plus size={20} strokeWidth={2.25} />
      </button>
    </div>
  );
};

export default Home;
