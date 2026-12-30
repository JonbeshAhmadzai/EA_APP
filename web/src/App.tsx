import { RouterProvider } from '@tanstack/react-router';
import { useEffect } from 'react';
import { startAccounts } from './accounts/account';
import { say } from './data/messages';
import { problemOf } from './data/useLoad';
import { openWorkspace } from './data/workspace';
import { router } from './router';

/**
 * Makes the app open without a connection. Only after the database has started: both download its biggest file,
 * and the second time it comes from the browser.
 */
function keepForOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
    console.warn('The app can’t be kept for use without a connection', error);
  });
}

let opening: Promise<void> | undefined;

export function App() {
  useEffect(() => {
    // Once, also when React runs effects twice.
    opening ??= Promise.all([startAccounts(), openWorkspace()])
      .catch((error: unknown) => {
        const { title, message } = problemOf(error);
        say(`${title}. ${message}`);
      })
      .then(keepForOffline);
  }, []);
  return <RouterProvider router={router} />;
}
