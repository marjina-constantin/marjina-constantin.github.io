import React, { useState, useEffect, useRef } from 'react';
import {
  useAuthDispatch,
  useAuthState,
  useData,
  useNotification,
} from '../../context';
import { activeTags } from '../../tags/catalog';
import { useTagCatalog } from '../../tags/store';
import { categories, notificationType } from '../../utils/constants';
import { AuthState, DataState, TransactionOrIncomeItem } from '../../types/types';
import { ButtonSpinner } from '../ui/LoadingSpinner';
import { addItemOffline, updateItemOffline } from '../../utils/offlineAPI';
import { getItemFromDB } from '../../utils/indexedDB';
import { fetchData, extractHashtags, addTagToText, removeTagFromText, hasTag } from '../../utils/utils';
import { useItemLocation } from '../../location/useItemLocation';
import { suggestAtPlace } from '../../location/suggest';
import LocationField, { TripChips } from '../location/LocationField';

interface TransactionFormProps {
  formType: 'add' | 'edit';
  values: any;
  onSuccess: () => void;
}

const TransactionForm: React.FC<TransactionFormProps> = ({
  formType,
  values,
  onSuccess,
}) => {
  const showNotification = useNotification();
  const dispatch = useAuthDispatch();
  const { data, dataDispatch } = useData() as DataState;
  const initialState = {
    field_amount: '',
    field_date: new Date().toISOString().substr(0, 10),
    field_category: '',
    field_description: '',
  };
  const [formState, setFormState] = useState(
    formType === 'add' ? initialState : values
  );
  const { token } = useAuthState() as AuthState;
  const catalog = useTagCatalog();
  const suggestionData = activeTags(catalog, formState.field_category || '');
  const categoryLocked = useRef(false);
  const appliedPlace = useRef('');
  const [placeHint, setPlaceHint] = useState('');
  const handleChange = (
    event: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >
  ) => {
    const value = event.target.value;
    setFormState({
      ...formState,
      [event.target.name]: value,
    });
    if (event.target.name === 'field_category') {
      categoryLocked.current = true;
      setSelectedTags([]);
    }
  };
  const itemLocation = useItemLocation({
    isNew: formType === 'add',
    date: formState.field_date,
    initial: values?.loc,
    withTrips: true,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    const node = {
      type: 'transaction',
      title: [formState.field_date],
      field_amount: [formState.field_amount],
      field_category: [formState.field_category],
      field_date: [formState.field_date],
      field_description: [formState.field_description],
      ...itemLocation.fields,
    };

    try {
      if (formType === 'add') {
        await addItemOffline(
          node,
          token,
          async (_item: TransactionOrIncomeItem) => {
            onSuccess();
            showNotification('Expense added.', notificationType.SUCCESS);
            setIsSubmitting(false);
            setFormState(initialState);
            setSelectedTags([]);
            categoryLocked.current = false;
            appliedPlace.current = '';
            setPlaceHint('');
            // Refresh data to show new item
            setTimeout(() => {
              fetchData(
                token,
                dataDispatch,
                dispatch,
                data.category,
                data.textFilter
              );
            }, 0);
          },
          (error: string) => {
            showNotification(error, notificationType.ERROR);
            setIsSubmitting(false);
          }
        );
      } else {
        // Edit mode
        const existingItem = await getItemFromDB(values.nid);
        if (!existingItem) {
          showNotification(
            'Couldn\'t find this expense. Try again.',
            notificationType.ERROR
          );
          setIsSubmitting(false);
          return;
        }

        await updateItemOffline(
          node,
          values.nid,
          token,
          existingItem,
          async (_item: TransactionOrIncomeItem) => {
            onSuccess();
            showNotification('Expense updated.', notificationType.SUCCESS);
            setIsSubmitting(false);
            setFormState(initialState);
            setSelectedTags([]);
            // Refresh data to show updated item
            setTimeout(() => {
              fetchData(
                token,
                dataDispatch,
                dispatch,
                data.category,
                data.textFilter
              );
            }, 0);
          },
          (error: string) => {
            showNotification(error, notificationType.ERROR);
            setIsSubmitting(false);
          }
        );
      }
    } catch (error) {
      showNotification(
        'Couldn\'t save this expense. Try again.',
        notificationType.ERROR
      );
      setIsSubmitting(false);
    }
  };

  const today: Date = new Date();
  const offset = today.getTimezoneOffset();
  const maxDay = new Date(today.getTime() - offset * 60 * 1000)
    .toISOString()
    .split('T')[0];

  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  
  useEffect(() => {
    if (formType !== 'add' || categoryLocked.current) return;
    const suggestion = suggestAtPlace(data.raw || [], itemLocation.location);
    const key = suggestion
      ? `${suggestion.cat}|${suggestion.tag || ''}|${suggestion.label}`
      : '';
    if (!suggestion || appliedPlace.current === key) return;
    appliedPlace.current = key;
    const categoryName = categories.find((entry) => entry.value === suggestion.cat)?.label || '';
    setPlaceHint(categoryName ? `Usually ${categoryName} in ${suggestion.label}` : '');
    setFormState((current: typeof initialState) => {
      const next = { ...current };
      if (!current.field_category) next.field_category = suggestion.cat;
      if (suggestion.tag && !current.field_description.trim()) {
        next.field_description = addTagToText(current.field_description, suggestion.tag);
      }
      return next;
    });
    if (suggestion.tag) {
      setSelectedTags((current) =>
        current.includes(suggestion.tag as string) ? current : [...current, suggestion.tag as string]
      );
    }
  }, [formType, itemLocation.location, data.raw]);

  // Initialize selected tags when editing based on existing hashtags
  useEffect(() => {
    if (formType === 'edit' && formState.field_description) {
      const existingTags = extractHashtags(formState.field_description);
      // Filter to only include tags that are in the current category's suggestions
      const validTags = existingTags.filter(tag => 
        suggestionData.some(suggestion => suggestion.toLowerCase() === tag.toLowerCase())
      );
      setSelectedTags(validTags);
    } else if (formType === 'add' && categoryLocked.current) {
      setSelectedTags([]);
    }
  }, [formType, formState.field_category, suggestionData]);

  const handleSuggestionClick = (suggestion: string) => {
    const hasTagInText = hasTag(formState.field_description, suggestion);
    let newDescription: string;
    
    if (hasTagInText) {
      // Remove tag if it exists
      newDescription = removeTagFromText(formState.field_description, suggestion);
      setSelectedTags(selectedTags.filter(t => t !== suggestion));
    } else {
      // Add tag if it doesn't exist (to the end)
      newDescription = addTagToText(formState.field_description, suggestion);
      setSelectedTags([...selectedTags, suggestion]);
    }
    
    setFormState({
      ...formState,
      field_description: newDescription,
    });
  };
  return (
    <div>
      <h2 className="page-title">{formType === 'add' ? 'Add expense' : 'Edit expense'}</h2>
      <form className="add-transaction" onSubmit={handleSubmit}>
        <input
          required
          placeholder="Amount"
          type="number"
          name="field_amount"
          value={formState.field_amount}
          onChange={handleChange}
        />
        <input
          required
          placeholder="Date"
          type="date"
          max={maxDay}
          name="field_date"
          value={formState.field_date}
          onChange={handleChange}
        />
        <select
          required
          name="field_category"
          value={formState.field_category}
          onChange={handleChange}
        >
          {categories.map((category, id) => (
            <option key={id} value={category.value}>
              {category.label}
            </option>
          ))}
        </select>
        {placeHint && <p className="place-hint">{placeHint}</p>}
        <textarea
          placeholder="Description"
          name="field_description"
          rows={3}
          value={formState.field_description}
          onChange={handleChange}
        />
        {suggestionData.length ? (
          <div className="filters__tags">
            {suggestionData.map((suggestion) => {
              const isSelected = selectedTags.includes(suggestion) || hasTag(formState.field_description, suggestion);
              return (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => handleSuggestionClick(suggestion)}
                  onMouseDown={(e) => e.preventDefault()}
                  className={`filters__tag ${isSelected ? 'filters__tag--selected' : ''}`}
                >
                  #{suggestion}
                </button>
              );
            })}
          </div>
        ) : null}
        <LocationField isNew={formType === 'add'} state={itemLocation} />
        <TripChips state={itemLocation} />
        <button type="submit" disabled={isSubmitting} className="button w-100">
          {isSubmitting ? (
            <ButtonSpinner />
          ) : formType === 'add' ? (
            'Add expense'
          ) : (
            'Edit expense'
          )}
        </button>
      </form>
    </div>
  );
};

export default TransactionForm;
