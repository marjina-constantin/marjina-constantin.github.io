import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAuthState } from '../../context';
import { useHideAmounts } from '../../hooks/useHideAmounts';
import { AuthState } from '../../types/types';

const HideAmountsToggle = () => {
  const { userIsLoggedIn } = useAuthState() as AuthState;
  const { hidden, toggle } = useHideAmounts();

  if (!userIsLoggedIn) return null;

  return (
    <button
      type="button"
      className={`hide-amounts-toggle${hidden ? ' is-on' : ''}`}
      onClick={toggle}
      aria-pressed={hidden}
      aria-label={hidden ? 'Show amounts' : 'Hide amounts'}
      title={hidden ? 'Show amounts' : 'Hide amounts'}
    >
      {hidden ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
    </button>
  );
};

export default HideAmountsToggle;
