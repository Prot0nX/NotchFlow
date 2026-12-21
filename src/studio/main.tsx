import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/globals.css';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { StudioApp } from './StudioApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary title="NotchFlow Studio">
      <StudioApp />
    </ErrorBoundary>
  </StrictMode>,
);
