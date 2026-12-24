import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { FeedbackProvider } from './context/FeedbackContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { listenForErrors } from './services/errorReport';
import { catchInstallPrompt } from './features/install/useInstallPrompt';
import { isIos } from './utils/platform';

if (import.meta.env.PROD) listenForErrors();
catchInstallPrompt();

// iOS zooms the page when a field smaller than 16px is focused. maximum-scale prevents that; iOS still allows pinch zoom.
// iOS only: on Android maximum-scale disables pinch zoom, so we leave it alone.
if (isIos()) {
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (viewport && !viewport.content.includes('maximum-scale')) viewport.content += ', maximum-scale=1';
}

// Production only: so the cache does not serve stale code on the dev server
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <FeedbackProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </FeedbackProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>
);
