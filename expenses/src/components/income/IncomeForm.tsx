import React, { useState, useEffect } from 'react';
import {
  useAuthDispatch,
  useAuthState,
  useData,
  useNotification,
} from '../../context';
import { notificationType } from '../../utils/constants';
import { INCOME_TAG_KEY, activeTags } from '../../tags/catalog';
import { useTagCatalog } from '../../tags/store';
import { AuthState, DataState, TransactionOrIncomeItem } from '../../types/types';
import { ItemLocation } from '../../location/model';
import { ButtonSpinner } from '../ui/LoadingSpinner';
import { addItemOffline, updateItemOffline } from '../../utils/offlineAPI';
import { getItemFromDB } from '../../utils/indexedDB';
import { fetchData, extractHashtags, addTagToText, removeTagFromText, hasTag } from '../../utils/utils';
import { useItemLocation } from '../../location/useItemLocation';
import LocationField from '../location/LocationField';

export interface IncomeFormValues {
  nid: string;
  field_amount: string;
  field_date: string;
  field_description: string;
  loc?: ItemLocation;
}

interface IncomeFormProps {
  formType: string;
  values: IncomeFormValues;
  onSuccess: () => void;
}

const IncomeForm: React.FC<IncomeFormProps> = ({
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
    field_description: '',
  };
  const [formState, setFormState] = useState(
    formType === 'add' ? initialState : values
  );
  const { token } = useAuthState() as AuthState;
  const catalog = useTagCatalog();
  const incomeTags = activeTags(catalog, INCOME_TAG_KEY);
  
  // Track selected tags for highlighting
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  
  // Initialize selected tags when editing
  useEffect(() => {
    if (formType === 'edit' && formState.field_description) {
      const existingTags = extractHashtags(formState.field_description);
      setSelectedTags(existingTags);
    }
  }, [formType, formState.field_description]);
  const handleChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const value = event.target.value;
    setFormState({
      ...formState,
      [event.target.name]: value,
    });
  };
  const itemLocation = useItemLocation({
    isNew: formType === 'add',
    date: formState.field_date,
    initial: values.loc,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    const node = {
      type: 'incomes',
      title: [formState.field_date],
      field_amount: [formState.field_amount],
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
            showNotification('Income added.', notificationType.SUCCESS);
            setIsSubmitting(false);
            setFormState(initialState);
            setSelectedTags([]);
            // Refresh data to show new item
            setTimeout(() => {
              fetchData(token, dataDispatch, dispatch);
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
            'Couldn\'t find this income. Try again.',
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
            showNotification('Income updated.', notificationType.SUCCESS);
            setIsSubmitting(false);
            setFormState(initialState);
            setSelectedTags([]);
            // Refresh data to show updated item
            setTimeout(() => {
              fetchData(token, dataDispatch, dispatch);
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
        'Couldn\'t save this income. Try again.',
        notificationType.ERROR
      );
      setIsSubmitting(false);
    }
  };

  const handleTagClick = (tag: string) => {
    const hasTagInText = hasTag(formState.field_description, tag);
    let newDescription: string;
    
    if (hasTagInText) {
      // Remove tag if it exists
      newDescription = removeTagFromText(formState.field_description, tag);
      setSelectedTags(selectedTags.filter(t => t !== tag));
    } else {
      // Add tag if it doesn't exist
      newDescription = addTagToText(formState.field_description, tag);
      setSelectedTags([...selectedTags, tag]);
    }
    
    setFormState({
      ...formState,
      field_description: newDescription,
    });
  };

  const today: Date = new Date();
  const offset = today.getTimezoneOffset();
  const maxDay = new Date(today.getTime() - offset * 60 * 1000)
    .toISOString()
    .split('T')[0];

  return (
    <div>
      <h2 className="page-title">{formType === 'add' ? 'Add income' : 'Edit income'}</h2>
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
        <textarea
          placeholder="Description"
          name="field_description"
          rows={3}
          value={formState.field_description}
          onChange={handleChange}
        />
        {incomeTags.length > 0 && (
        <div className="filters__tags">
          {incomeTags.map((tag) => {
            const isSelected = selectedTags.includes(tag) || hasTag(formState.field_description, tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => handleTagClick(tag)}
                onMouseDown={(e) => e.preventDefault()}
                className={`filters__tag ${isSelected ? 'filters__tag--selected' : ''}`}
              >
                #{tag}
              </button>
            );
          })}
        </div>
        )}
        <LocationField isNew={formType === 'add'} state={itemLocation} />
        <button type="submit" disabled={isSubmitting} className="button w-100">
          {isSubmitting ? (
            <ButtonSpinner />
          ) : formType === 'add' ? (
            'Add income'
          ) : (
            'Edit income'
          )}
        </button>
      </form>
    </div>
  );
};

export default IncomeForm;
