import { create } from 'zustand';

export type Theme = 'light' | 'dark';

const KEY = 'theme';
const MENU = 'menu';

function stored(): Theme {
  const saved = localStorage.getItem(KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

interface Settings {
  /** The menu shows its names next to the icons. */
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

export const useSettings = create<Settings>()((set) => ({
  menuOpen: false,
  setMenuOpen: (menuOpen) => {
    localStorage.setItem(MENU, menuOpen ? 'open' : 'slim');
    set({ menuOpen });
  },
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
  const menu = localStorage.getItem(MENU);
  // From this width, the open menu takes no room from the reports.
  const menuOpen = menu ? menu === 'open' : window.matchMedia('(min-width: 1600px)').matches;
  useSettings.setState({ theme, menuOpen });
}
