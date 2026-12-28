import { render, screen } from '@testing-library/react';
import { beforeAll, expect, it, vi } from 'vitest';
import pkg from '../package.json';
import { App } from './App';
import { readChoice } from './reports/reports';

// Before the modules load.
vi.hoisted(() => {
  localStorage.setItem('onboarded', 'yes');
});
beforeAll(() => {
  vi.stubGlobal('scrollTo', () => undefined);
});

it('shows the home screen, the sections and the package version', async () => {
  render(<App />);
  // Home is loaded when needed, with its charts.
  const title = await screen.findByRole('heading', { level: 1 }, { timeout: 4000 });
  expect(title.textContent).toContain('Sep 2026');
  expect(screen.getByRole('navigation', { name: 'Sections' }).querySelectorAll('a')).toHaveLength(
    8,
  );
  expect(screen.getByText(`Version ${pkg.version}`, { exact: false })).toBeTruthy();
});

it('reads the settings of a report from the address, and ignores wrong ones', () => {
  expect(readChoice({ flow: 'export', product: 76042910, measure: 'kilos', other: 1 })).toEqual({
    flow: 'export',
    product: '76042910',
  });
});
