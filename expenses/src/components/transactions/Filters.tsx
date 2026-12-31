import React, { useLayoutEffect, useRef, useState, useCallback, useEffect, useMemo } from 'react';
import { Plane, Search, X } from 'lucide-react';
import { categories } from '../../utils/constants';
import { activeTags } from '../../tags/catalog';
import { useTagCatalog } from '../../tags/store';
import { useData } from '../../context';
import { DataState } from '../../types/types';
import { TRAVEL_CATEGORY, visibleTrips } from '../../trips/model';
import { useTrips } from '../../trips/store';

function Filters() {
  const { data, dataDispatch } = useData() as DataState;
  const catalog = useTagCatalog();
  const { trips } = useTrips();
  const tripChips = useMemo(() => {
    const used = new Set(
      (data.raw || [])
        .filter((item) => item.type === 'transaction' && item.loc?.trip)
        .map((item) => item.loc!.trip as string)
    );
    return visibleTrips(trips).filter((trip) => used.has(trip.id));
  }, [trips, data.raw]);

  const [state, setState] = useState({
    category: data.category ?? '',
    textFilter: data.textFilter ?? '',
    tripFilter: data.tripFilter ?? '',
  });
  const [showTextFilter, setShowTextFilter] = useState(false);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  // Ref to store debounce timeout ID - avoids stale closures and unnecessary re-renders
  const debounceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  // Ref to store latest state values for debounce callback
  const stateRef = useRef(state);
  
  // Keep stateRef in sync with state (no re-renders triggered)
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Sync local state with external state on mount only (avoids cursor jumps while typing)
  // Note: Initial state is already set from data, but this handles edge cases where
  // component mounts before data is loaded
  useEffect(() => {
    const externalCategory = data.category ?? '';
    const externalTextFilter = data.textFilter ?? '';
    const externalTripFilter = data.tripFilter ?? '';
    const current = stateRef.current;
    
    if (
      externalCategory !== current.category ||
      externalTextFilter !== current.textFilter ||
      externalTripFilter !== current.tripFilter
    ) {
      setState({
        category: externalCategory,
        textFilter: externalTextFilter,
        tripFilter: externalTripFilter,
      });
    }
    // Only sync on mount - don't re-sync on every external change to avoid interrupting typing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Empty deps = mount only

  // Cleanup debounce on unmount
  useEffect(() => {
    return () => {
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }
    };
  }, []);

  const applyFilter = useCallback(
    (next: { category: string; textFilter: string; tripFilter: string }) => {
      dataDispatch({
        type: 'FILTER_DATA',
        category: next.category,
        textFilter: next.textFilter,
        tripFilter: next.tripFilter,
      });
    },
    [dataDispatch]
  );

  // Debounced dispatch function - uses refs to avoid stale closures
  const debouncedDispatch = useCallback(() => {
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }
    
    debounceTimeoutRef.current = setTimeout(() => {
      applyFilter(stateRef.current);
      debounceTimeoutRef.current = null;
    }, 300); // 300ms debounce - good balance between responsiveness and performance
  }, [applyFilter]);

  const handleCategoryChange = useCallback((
    event: React.ChangeEvent<HTMLSelectElement>
  ) => {
    const category = event.target.value;
    const next = {
      ...stateRef.current,
      category,
      ...(category !== TRAVEL_CATEGORY ? { tripFilter: '' } : {}),
    };
    setState(next);
    // Category changes are immediate (dropdown selection, no need to debounce)
    // Cancel any pending text filter debounce and dispatch immediately
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
      debounceTimeoutRef.current = null;
    }
    applyFilter(next);
  }, [applyFilter]);

  const handleTextFilterChange = useCallback((
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const textFilter = event.target.value;
    // Update local state immediately for responsive UI
    setState((prevState) => ({
      ...prevState,
      textFilter,
    }));
    // Debounce the actual dispatch to reducer
    debouncedDispatch();
  }, [debouncedDispatch]);

  const handleTagClick = useCallback((tag: string) => {
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
      debounceTimeoutRef.current = null;
    }
    const nextText = stateRef.current.textFilter.toLowerCase() === tag.toLowerCase() ? '' : tag;
    const next = { ...stateRef.current, textFilter: nextText };
    setState(next);
    if (nextText) setShowTextFilter(true);
    applyFilter(next);
  }, [applyFilter]);

  const handleTripClick = useCallback((id: string) => {
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
      debounceTimeoutRef.current = null;
    }
    const next = {
      ...stateRef.current,
      tripFilter: stateRef.current.tripFilter === id ? '' : id,
    };
    setState(next);
    applyFilter(next);
  }, [applyFilter]);

  const handleClearFilters = useCallback(() => {
    // Cancel any pending debounce
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
      debounceTimeoutRef.current = null;
    }
    const next = { category: '', textFilter: '', tripFilter: '' };
    setState(next);
    setShowTextFilter(false);
    applyFilter(next);
  }, [applyFilter]);

  useLayoutEffect(() => {
    if (showTextFilter && textInputRef.current) {
      textInputRef.current.focus();
    }
  }, [showTextFilter]);

  return (
    <div className="filters">
      <div className="filters__search">
        {!showTextFilter ? (
          <button
            className="filters__search-button"
            onClick={() => setShowTextFilter(true)}
            aria-label="Search"
          >
            <Search size={18} />
          </button>
        ) : (
          <div className="filters__search-input-wrapper">
            <Search size={18} className="filters__search-icon" />
            <input
              ref={textInputRef}
              type="text"
              value={state.textFilter}
              name="textFilter"
              onChange={handleTextFilterChange}
              placeholder="Filter by text"
              className="filters__input"
            />
            <button
              className="filters__close-button"
              onClick={() => {
                // Cancel any pending debounce
                if (debounceTimeoutRef.current) {
                  clearTimeout(debounceTimeoutRef.current);
                  debounceTimeoutRef.current = null;
                }
                setShowTextFilter(false);
                const next = { ...stateRef.current, textFilter: '' };
                setState(next);
                applyFilter(next);
              }}
              aria-label="Close search"
            >
              <X size={16} />
            </button>
          </div>
        )}
      </div>
      <select
        value={state.category}
        name="category"
        onChange={handleCategoryChange}
        className="filters__select"
      >
        {categories.map((category, id) => (
          <option key={id} value={category.value}>
            {category.label}
          </option>
        ))}
      </select>
      {(state.textFilter || state.category || state.tripFilter) && (
        <button onClick={handleClearFilters} className="filters__clear-button">
          Clear Filters
        </button>
      )}
      {state.category === TRAVEL_CATEGORY && tripChips.length > 0 && (
        <div className="filters__tags trip-chips">
          {tripChips.map((trip) => {
            const selected = state.tripFilter === trip.id;
            return (
              <button
                key={trip.id}
                type="button"
                onClick={() => handleTripClick(trip.id)}
                onMouseDown={(event) => event.preventDefault()}
                className={`filters__tag trip-chips__chip${selected ? ' filters__tag--selected' : ''}`}
                aria-pressed={selected}
              >
                <Plane size={14} aria-hidden />
                <span>{trip.name}</span>
              </button>
            );
          })}
        </div>
      )}
      {state.category && activeTags(catalog, state.category).length > 0 && (
        <div className="filters__tags">
          {activeTags(catalog, state.category).map((tag) => {
            const isSelected = state.textFilter.toLowerCase() === tag.toLowerCase();
            return (
              <button
                key={tag}
                type="button"
                onClick={() => handleTagClick(tag)}
                onMouseDown={(event) => event.preventDefault()}
                className={`filters__tag ${isSelected ? 'filters__tag--selected' : ''}`}
              >
                #{tag}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default React.memo(Filters);
