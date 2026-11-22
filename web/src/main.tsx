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
const params = new URLSearchParams(location.search);
const Page = params.has('lotniska') || params.has('lotnisko') ? AirportPage : params.has('planer') ? PlannerPage : params.has('zobacz') ? SightsPage : params.has('wycieczki') ? TripsPage : params.has('urlop') ? LeavePage : params.has('dokad') ? QuizPage : null;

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
