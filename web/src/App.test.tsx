import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import pkg from '../package.json';
import { App } from './App';

// The checks need a real browser and are covered by e2e/feasibility.spec.ts.
vi.mock('./feasibility/FeasibilityPage', () => ({ FeasibilityPage: () => null }));

it('shows the app name and the package version', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Comext Aluminium Trade');
  expect(screen.getByText(`Version ${pkg.version}`)).toBeTruthy();
});
