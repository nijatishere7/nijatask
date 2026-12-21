import { isAxiosError } from 'axios';
import api from './api';

/** At most this many reports per page load, so a repeating error does not flood the server */
const MAX_REPORTS = 5;
let sent = 0;

/** Sends an unexpected browser error to the server log. Only the error text and page path are sent, no user data */
export const reportError = (error: unknown) => {
  if (sent >= MAX_REPORTS) return;
  // Network/API errors are already shown to the user and logged on the server
  if (isAxiosError(error)) return;
  sent++;
  const err = error instanceof Error ? error : new Error(String(error));
  api
    .post('/client-errors', {
      message: `${err.name}: ${err.message}`.slice(0, 500),
      stack: err.stack?.slice(0, 4000),
      url: window.location.pathname.slice(0, 300),
    })
    .catch(() => {});
};

/** Listens for uncaught errors (called once in main.tsx) */
export const listenForErrors = () => {
  window.addEventListener('error', (e) => reportError(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
};
