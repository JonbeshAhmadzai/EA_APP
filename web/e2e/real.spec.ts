/**
 * The real site with the real figures, and nothing replaced: APP_URL=https://… pnpm exec playwright test real
 * The other tests put test figures in the place of the shared base, also there.
 */
import { expect, test } from '@playwright/test';
import { APP } from './app';

test.skip(!process.env.APP_URL, 'only for the real site');

test('shows real figures, and opens again without a connection', async ({ page, context }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(String(error)));
  await context.addInitScript(() => {
    localStorage.setItem('onboarded', 'yes');
  });
  const url = `${APP}/analysis/division_summary?group=extrusions`;
  await page.goto(url);
  const total = page.getByRole('row', { name: /^Total/ }).first();
  await expect(total).toBeVisible({ timeout: 30_000 });
  const figures = String(await total.textContent());
  expect(figures).toMatch(/\d{3},\d{3}/);
  expect(problems).toEqual([]);

  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.goto(url);
  await expect(total).toHaveText(figures, { timeout: 30_000 });
});

test('files are small, kept for long, and never the start page', async ({ page, request }) => {
  const html = await (await request.get(APP)).text();
  const script = /\/assets\/[^"]+\.js/.exec(html)?.[0] ?? '';
  const file = await request.get(APP + script);
  expect(file.headers()['cache-control']).toContain('immutable');
  const missing = await request.get(`${APP}/assets/none.js`);
  expect.soft(missing.headers()['cache-control'] ?? '').not.toContain('immutable');

  // The database is 34 MB, and must arrive compressed.
  const database = page.waitForResponse((response) => /duckdb-eh.*\.wasm$/.test(response.url()));
  await page.goto(APP);
  expect((await database).headers()['content-encoding']).toMatch(/^(br|gzip|zstd)$/);
});
