import Charts from '../pages/Charts';
import Home from '../pages/Home';
import Login from '../pages/Login';
import Profile from '../pages/Profile';
import Income from '../pages/Income';
import LazyAssistant from '../pages/LazyAssistant';
import LazyTrips from '../pages/LazyTrips';

const routes = [
  {
    path: '/expenses/login',
    component: Login,
    isPrivate: false,
  },
  {
    path: '/expenses/charts',
    component: Charts,
    isPrivate: true,
  },
  {
    path: '/expenses',
    component: Home,
    isPrivate: true,
  },
  {
    path: '/expenses/user',
    component: Profile,
    isPrivate: true,
  },
  {
    path: '/expenses/income',
    component: Income,
    isPrivate: true,
  },
  {
    path: '/expenses/assistant',
    component: LazyAssistant,
    isPrivate: true,
  },
  {
    path: '/expenses/trips',
    component: LazyTrips,
    isPrivate: true,
  },
];

export default routes;
