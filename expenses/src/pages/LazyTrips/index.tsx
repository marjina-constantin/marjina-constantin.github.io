import React, { Suspense } from 'react';
import { PageLoader } from '../../components/ui/LoadingSpinner';

const Trips = React.lazy(() => import('../Trips'));

const LazyTrips = () => (
  <Suspense fallback={<PageLoader />}>
    <Trips />
  </Suspense>
);

export default LazyTrips;
