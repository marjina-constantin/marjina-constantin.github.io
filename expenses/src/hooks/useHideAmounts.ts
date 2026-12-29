import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'hideAmounts';
export const HIDE_AMOUNTS_CLASS = 'hide-amounts';

const listeners = new Set<() => void>();

const readStored = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};

let hidden = readStored();

const applyClass = (value: boolean) => {
  document.documentElement.classList.toggle(HIDE_AMOUNTS_CLASS, value);
};

if (typeof document !== 'undefined') {
  applyClass(hidden);
}

const setHiddenValue = (value: boolean) => {
  hidden = value;
  applyClass(value);
  try {
    localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
  } catch {
    // Storage full: keep the in-memory / class state only.
  }
  listeners.forEach((listener) => listener());
};

/** Shoulder-surfing privacy: hide balances and sums on screen. */
export const useHideAmounts = () => {
  const [, setTick] = useState(0);

  useEffect(() => {
    const onChange = () => setTick((n) => n + 1);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const toggle = useCallback(() => {
    setHiddenValue(!hidden);
  }, []);

  return { hidden, toggle };
};
