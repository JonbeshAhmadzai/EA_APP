import { create } from 'zustand';

/** Whether the app works with the figures that are in this browser. */
export const useConnection = create<{ offline: boolean }>()(() => ({
  offline: !navigator.onLine,
}));

export const setOffline = (offline: boolean) => {
  if (useConnection.getState().offline !== offline) useConnection.setState({ offline });
};

window.addEventListener('online', () => {
  setOffline(false);
});
window.addEventListener('offline', () => {
  setOffline(true);
});
