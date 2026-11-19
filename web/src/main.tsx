import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/sofia-sans-semi-condensed';
import '@fontsource-variable/azeret-mono';
import './index.css';
import App from './App';

// podstrona „Z lotniska do miasta” (?lotniska, ?lotnisko=BGY) — z mapą ulic, ładowana osobno
const AirportPage = lazy(() => import('./components/AirportPage'));
const params = new URLSearchParams(location.search);
const airportView = params.has('lotniska') || params.has('lotnisko');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {airportView ? (
      <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
        <AirportPage />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
