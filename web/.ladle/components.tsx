import { useLadleContext, type GlobalProvider } from '@ladle/react';
import { createElement, useEffect } from 'react';
import '../src/design/tokens.css';
import '../src/test/setup';
import { useSettings, type Theme } from '../src/design/theme';

export const Provider: GlobalProvider = ({ children }) => {
  const { globalState } = useLadleContext();
  const theme = globalState.theme as Theme;
  useEffect(() => {
    useSettings.getState().setTheme(theme);
  }, [theme]);
  // Ladle doesn't compile JSX in this file with the new runtime.
  return createElement('main', { className: 'space-y-6 p-6' }, children);
};
