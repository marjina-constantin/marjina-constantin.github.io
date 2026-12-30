import React from 'react';
import { formatNumber } from '../../utils/utils';

const TripBudget = ({ total, budget }: { total: number; budget?: number }) => {
  if (!budget) return null;
  const left = budget - total;
  return (
    <div className={`trip-budget${left < 0 ? ' is-over' : ''}`}>
      <div className="trip-budget__bar">
        <span style={{ width: `${Math.min(100, (total / budget) * 100)}%` }} />
      </div>
      <div className="trip-budget__text">
        <span className="hideable-amount">{formatNumber(Math.abs(left))}</span>
        {left < 0 ? ' over the budget of ' : ' left of '}
        <span className="hideable-amount">{formatNumber(budget)}</span>
      </div>
    </div>
  );
};

export default TripBudget;
