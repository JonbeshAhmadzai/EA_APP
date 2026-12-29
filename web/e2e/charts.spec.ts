/** The product levels of Data explorer, and the ways to draw a chart. */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, expectAccessible, here, open, ready, saved, test, THEMES, useTheme } from './app';

test.use({ viewport: { width: 1440, height: 900 } });

const FILE = here('fixtures/comext-hs4-live.csv');
const firstRow = async (page: Page) => {
  const cells = page
    .getByRole('row')
    .filter({ has: page.getByRole('gridcell') })
    .first();
  await expect(cells).toBeVisible();
  return cells.getByRole('gridcell').allInnerTexts();
};

test('Data explorer by HS2, HS4, HS6 and CN8, with descriptions or without', async ({
  page,
}, info) => {
  const show = async (query: string) => {
    await open(page, `/explorer?partners=CN&from=2026-09&to=2026-09&${query}`);
    return firstRow(page);
  };
  // One product was chosen, but the row is the whole heading.
  const heading = await show('products=76061193&rows=HS4');
  expect(heading[1]).toBe('7606');
  expect(heading).toEqual(await show('products=7606&rows=chosen'));
  expect(heading).not.toEqual(await show('products=76061193&rows=chosen'));
  expect((await show('products=7606&rows=HS6'))[1]).toMatch(/^7606\d\d$/);

  await open(page, '/explorer?products=2606&partners=&from=2025-01&to=2026-09');
  await page.getByRole('radio', { name: 'HS2' }).check();
  await page.getByRole('button', { name: 'Show data' }).click();
  await expect(page.getByText('The app has 2606 of 26.')).toBeVisible();
  expect((await firstRow(page))[1]).toBe('26');

  const names = page.getByRole('columnheader', { name: 'Description' });
  await expect(names).toBeVisible();
  const csv = async () => {
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV', exact: true }).click();
    return readFileSync(await saved(waiting, info), 'utf8')
      .slice(1)
      .split('\r\n')[0];
  };
  expect(await csv()).toContain(',product,description,hs4,');
  await page.getByRole('checkbox', { name: 'With product descriptions' }).uncheck();
  await expect(names).toHaveCount(0);
  expect(await csv()).toContain(',product,hs4,');
});

for (const theme of THEMES)
  test(`every way to draw a chart, ${theme}`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await useTheme(page, theme);
    await open(page, '/analysis/file');
    await page.getByLabel('Excel or CSV file').setInputFiles(FILE);
    const analyses = page.getByRole('group', { name: 'What kind of analysis?' });
    await expect(analyses).toBeVisible({ timeout: 30_000 });
    const seen = new Set<string>();
    for (const name of [
      'Top partners',
      'Market share',
      'Trend',
      'Price per tonne',
      'Growth rates',
    ]) {
      const button = analyses.getByRole('button', { name });
      if (!(await button.count())) throw new Error(`No analysis ${name}`);
      await button.click();
      await ready(page);
      const figure = page.getByRole('figure').last();
      const type = figure.getByRole('combobox', { name: /^Chart type/ });
      for (const way of await type.locator('option').allInnerTexts()) {
        await type.selectOption(way);
        const toggle = figure.getByRole('button', { name: 'Show the figures' });
        if (await toggle.count()) await toggle.click();
        await expect(figure.locator('svg path').first()).toBeAttached();
        await figure.screenshot({ path: info.outputPath(`${name} ${way}.png`) });
        if (await toggle.count()) await toggle.click();
        seen.add(way);
      }
      // Prices can't be added up.
      if (name === 'Price per tonne')
        await expect(type.getByRole('option', { name: 'Treemap' })).toHaveCount(0);
    }
    expect([...seen].toSorted()).toEqual([
      'Bars',
      'Columns',
      'Doughnut',
      'Heatmap',
      'Lines',
      'Stacked areas',
      'Stacked columns',
      'Treemap',
    ]);
    await expectAccessible(page, 'chart menus');
  });
