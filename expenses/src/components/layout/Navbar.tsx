import { NavLink } from 'react-router-dom';
import { useAuthState } from '../../context';
import {
  List,
  PieChart,
  Luggage,
  Sparkles,
  TrendingUp,
  User,
} from 'lucide-react';
import React from 'react';
import { AuthState } from '../../types/types';

export default function Navbar() {
  const { userIsLoggedIn } = useAuthState() as AuthState;

  if (!userIsLoggedIn) {
    return null;
  }

  return (
    <div className="navbar">
      <ul>
        <li>
          <NavLink to="/expenses/" end>
            <List />
          </NavLink>
        </li>
        <li>
          <NavLink to="/expenses/charts">
            <PieChart />
          </NavLink>
        </li>
        <li>
          <NavLink to="/expenses/income">
            <TrendingUp />
          </NavLink>
        </li>
        <li>
          <NavLink to="/expenses/trips" aria-label="Trips">
            <Luggage />
          </NavLink>
        </li>
        <li>
          <NavLink to="/expenses/assistant" aria-label="Assistant">
            <Sparkles />
          </NavLink>
        </li>
        {userIsLoggedIn ? (
          <li>
            <NavLink to="/expenses/user">
              <User />
            </NavLink>
          </li>
        ) : (
          ''
        )}
      </ul>
    </div>
  );
}
