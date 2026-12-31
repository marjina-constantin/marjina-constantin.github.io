import React, { useLayoutEffect, useState, useMemo, useRef } from 'react';
import { useNotification } from '../../context';
import { deleteNode, fetchData } from '../../utils/utils';
import Modal from '../../components/ui/Modal';
import ConfirmDeleteModal from '../../components/ui/ConfirmDeleteModal';
import TransactionForm from '../../components/transactions/TransactionForm';
import TransactionList from '../../components/transactions/TransactionList';
import Filters from '../../components/transactions/Filters';
import HomeTripCard from '../../components/trips/HomeTripCard';
import { notificationType, categories } from '../../utils/constants';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { TransactionOrIncomeItem } from '../../types/types';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import { useDataFetcher } from '../../hooks/useDataFetcher';
import { homeMonthIndex } from '../../budgets/model';

const Home = () => {
  const showNotification = useNotification();
  const { data, dataDispatch, token, dispatch, noData, loading } = useDataFetcher();
  const [showDeleteModal, setShowDeleteModal] = useState<string | false>(false);
  const [showFormModal, setShowFormModal] = useState(false);
  const [isNewModal, setIsNewModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const items = data.filtered || data;
  const hasGroupedData = items.groupedData && Object.keys(items.groupedData).length > 0;

  const [focusedItem, setFocusedItem] = useState({});

  const handleClearChangedItem = (id: string) => {
    dataDispatch({ type: 'CLEAR_CHANGED_ITEM', id });
  };

  const handleEdit = (id: string) => {
    const item = items.groupedData[currentMonth].find(
      (item: TransactionOrIncomeItem) => item.id === id
    );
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

  return (
    <div style={{ overflowX: 'hidden', width: '100%' }}>
      <ConfirmDeleteModal
        show={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => confirmDelete(showDeleteModal)}
        isSubmitting={isSubmitting}
        itemLabel="expense"
        preview={(() => {
          if (!showDeleteModal || !items.groupedData?.[currentMonth]) return undefined;
          const item = items.groupedData[currentMonth].find(
            (entry: TransactionOrIncomeItem) => entry.id === showDeleteModal
          );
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
      {!isFiltered && <HomeTripCard raw={data.raw} />}

      {loading && <PageLoader />}

      {!loading && !noData && hasGroupedData && (
        <>
          <TransactionList
            transactions={items.groupedData[currentMonth]}
            categoryLabels={categories}
            onEdit={handleEdit}
            onDelete={(id) => setShowDeleteModal(id)}
            changedItems={data.changedItems}
            handleClearChangedItem={handleClearChangedItem}
            month={currentMonth}
            total={items.totals[currentMonth]}
            incomeTotals={items.incomeTotals}
          />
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
        </>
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