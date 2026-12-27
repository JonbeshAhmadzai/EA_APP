import { expect, test } from '@playwright/test';

test('the production build renders without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // Chromium asks for a favicon the app doesn't have yet (branding is Phase 9).
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
  });

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Comext Aluminium Trade' })).toBeVisible();
  expect(errors).toEqual([]);
});
