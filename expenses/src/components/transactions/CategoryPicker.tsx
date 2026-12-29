import React, { useEffect, useRef, useState } from 'react';
import { categories } from '../../utils/constants';
import { getCategoryIcon, getCategoryTint } from '../../utils/categoryIcons';

interface CategoryPickerProps {
  name: string;
  value: string | undefined;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
}

const options = categories.filter((category) => category.value);

/** Scrollable icon strip. Native radios give arrow keys and `required`. */
const CategoryPicker: React.FC<CategoryPickerProps> = ({ name, value, onChange }) => {
  const listRef = useRef<HTMLDivElement>(null);
  const [invalid, setInvalid] = useState(false);
  const current = String(value ?? '');
  const selected = options.find((category) => category.value === current);

  // Keep the selected tile centered
  useEffect(() => {
    const list = listRef.current;
    const tile = list?.querySelector('input:checked')?.parentElement;
    if (!list || !tile) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({
      left: tile.offsetLeft - (list.clientWidth - tile.offsetWidth) / 2,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }, [current]);

  return (
    <fieldset className={`category-picker${invalid ? ' is-invalid' : ''}`}>
      <legend>Category</legend>
      <div key={current} className="category-picker__caption" aria-hidden>
        {selected?.label ?? (invalid ? 'Choose a category' : 'Category')}
      </div>
      <div className="category-picker__list" ref={listRef}>
        {options.map((category) => {
          const Icon = getCategoryIcon(category.value);
          return (
            <label
              key={category.value}
              className="category-picker__option"
              title={category.label}
              style={
                { '--category-tint': getCategoryTint(category.value) } as React.CSSProperties
              }
            >
              <input
                type="radio"
                required
                name={name}
                value={category.value}
                aria-label={category.label}
                checked={category.value === current}
                onChange={(event) => {
                  setInvalid(false);
                  onChange(event);
                }}
                onInvalid={() => setInvalid(true)}
              />
              <span className="category-picker__icon">
                <Icon size={20} strokeWidth={1.75} aria-hidden />
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
};

export default CategoryPicker;
