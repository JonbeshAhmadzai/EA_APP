import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import pkg from '../package.json';
import { App } from './App';

it('shows the app name and the package version', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Comext Aluminium Trade');
  expect(screen.getByText(`Version ${pkg.version}`)).toBeTruthy();
});
