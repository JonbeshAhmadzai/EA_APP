import { create } from 'zustand';

export type Theme = 'light' | 'dark';

const KEY = 'theme';

function stored(): Theme {
  const saved = localStorage.getItem(KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

interface Settings {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

export const useSettings = create<Settings>()((set) => ({
  theme: 'light',
  setTheme: (theme) => {
    localStorage.setItem(KEY, theme);
    applyTheme(theme);
    set({ theme });
  },
}));

/** Call once, before the first render. */
export function startTheme() {
  const theme = stored();
  applyTheme(theme);
  useSettings.setState({ theme });
}
