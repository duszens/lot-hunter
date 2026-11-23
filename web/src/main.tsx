import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/sofia-sans-semi-condensed';
import '@fontsource-variable/azeret-mono';
import './index.css';
import App from './App';

// podstrony ładowane osobno: „Z lotniska do miasta” (mapa ulic), planer podróży, przewodniki „Co warto zobaczyć”
const AirportPage = lazy(() => import('./components/AirportPage'));
const PlannerPage = lazy(() => import('./components/PlannerPage'));
const SightsPage = lazy(() => import('./components/SightsPage'));
const TripsPage = lazy(() => import('./components/TripsPage'));
const LeavePage = lazy(() => import('./components/LeavePage'));
const QuizPage = lazy(() => import('./components/QuizPage'));
const ToolsPage = lazy(() => import('./components/ToolsPage'));
const ClaimPage = lazy(() => import('./components/ClaimPage'));
const BagsPage = lazy(() => import('./components/BagsPage'));
const PackingPage = lazy(() => import('./components/PackingPage'));
const TrainPage = lazy(() => import('./components/TrainPage'));
const TravelMapPage = lazy(() => import('./components/TravelMapPage'));
const RecordsPage = lazy(() => import('./components/RecordsPage'));
const params = new URLSearchParams(location.search);
const PAGES: [string[], typeof AirportPage][] = [
  [['lotniska', 'lotnisko'], AirportPage],
  [['planer'], PlannerPage],
  [['zobacz'], SightsPage],
  [['wycieczki'], TripsPage],
  [['urlop'], LeavePage],
  [['dokad'], QuizPage],
  [['narzedzia'], ToolsPage],
  [['odszkodowanie'], ClaimPage],
  [['bagaz'], BagsPage],
  [['pakowanie'], PackingPage],
  [['pociag'], TrainPage],
  [['mapa'], TravelMapPage],
  [['rekordy'], RecordsPage],
];
const Page = PAGES.find(([keys]) => keys.some((k) => params.has(k)))?.[1] ?? null;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {Page ? (
      <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
        <Page />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);

// aplikacja instalowalna (PWA): pamięć podręczna strony i danych do pracy przy słabym zasięgu
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}
