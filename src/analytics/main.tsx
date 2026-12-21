import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/globals.css';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { AnalyticsApp } from './AnalyticsApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary title="NotchFlow Analytics">
      <AnalyticsApp />
    </ErrorBoundary>
  </StrictMode>,
);
