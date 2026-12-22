import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/globals.css';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { NotchApp } from './NotchApp';

document.addEventListener('contextmenu', (e) => e.preventDefault());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary title="NotchFlow">
      <NotchApp />
    </ErrorBoundary>
  </StrictMode>,
);
