/** The two main ways to use the app, from the first click to the exported file. */
import { readFileSync } from 'node:fs';
import {
  expect,
  expected,
  expectMessage,
  LATEST,
  open,
  python,
  ready,
  saved,
  shown,
  summary,
  test,
} from './app';

test.use({ viewport: { width: 1440, height: 900 } });

test('Analysis: division summary of extrusions, in euros, to Excel', async ({ page }, info) => {
  await open(page, '/');
  await page.getByRole('link', { name: 'Analysis', exact: true }).click();
  await page.getByRole('link', { name: 'Division summary' }).click();
  await page.getByLabel('Product group').selectOption('Extrusions');
  await expect(page.getByLabel('Reporter')).toHaveValue('EU27_2020');
  await expect(page.getByRole('radio', { name: 'Imports' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Extra-EU' })).toBeChecked();
  await ready(page);

  const [tonnes = [], euros = []] = expected([
    summary('7604,7608'),
    summary('7604,7608', { measure: 'value_eur' }),
  ]);
  const table = page.getByRole('table').first();
  const names = () => table.locator('tbody th').allTextContents();
  const columns = ['y2', 'y1', 'y', 'ytd_prior', 'ytd_current'];
  const figures = (rows: typeof tonnes, measure: string) =>
    rows.map((row) =>
      columns.map((column) => (row[column] === null ? '–' : shown(row[column], measure))),
    );
  const cells = () =>
    table
      .locator('tbody tr')
      .evaluateAll((rows) =>
        rows.map((row) => [...row.querySelectorAll('td')].slice(0, 5).map((td) => td.textContent)),
      );
  expect(await table.getByRole('columnheader').allTextContents()).toEqual([
    'Partner',
    '2023',
    '2024',
    '2025',
    'Jan–Sep 2025',
    'Jan–Sep 2026',
    '2025 vs 2024 %',
    'Jan–Sep 2026 vs 2025 %',
  ]);
  // Top 10, Rest of world and Total.
  expect(tonnes.map(({ kind }) => kind)).toEqual([
    ...Array.from({ length: 10 }, () => 'partner'),
    'rest',
    'total',
  ]);
  expect(await names()).toEqual(tonnes.map(({ name }) => name));
  expect((await names()).slice(-2)).toEqual(['Rest of world', 'Total']);
  expect(await cells()).toEqual(figures(tonnes, 'qty_tonnes'));
  await expect(page.getByRole('img', { name: /^Chart: Extrusions/ })).toBeVisible();

  await page.getByRole('radio', { name: '€ thousand' }).check();
  await ready(page);
  await expect.poll(cells).toEqual(figures(euros, 'value_eur'));
  const total = (await cells()).at(-1) ?? [];

  const file = await saved(
    (async () => {
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export to Excel' }).click();
      return download;
    })(),
    info,
  );
  expect(file).toMatch(/Summary_Extrusions_EU27_Imports_2026-09\.xlsx$/);
  console.log(
    python('check_report.py', file, '7604,7608', 'value_eur', String(total[2]), String(total[4])),
  );
  await expectMessage(page, 'Saved Summary_Extrusions_EU27_Imports_2026-09.xlsx');
  await page.getByRole('link', { name: 'Workspace' }).click();
  await expect(page.getByRole('table', { name: 'Files you exported' })).toContainText(
    'Summary_Extrusions_EU27_Imports_2026-09.xlsx',
  );
});

test('Data explorer: every code of 7606, to a chart, CSV, Excel and a report', async ({
  page,
}, info) => {
  await open(page, '/explorer');
  // Only heading 7606, and every partner.
  const products = page.getByRole('button', { name: /^Products / });
  await products.click();
  const list = page.getByRole('dialog');
  await list.getByRole('option', { name: /76061193/ }).click();
  await list.getByRole('option', { name: /76061292/ }).click();
  await page.keyboard.type('7606');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(products).toHaveText('7606');
  const partners = page.getByRole('button', { name: /^Partners / });
  await partners.click();
  for (const name of ['China', 'Türkiye', 'Switzerland', 'Norway'])
    await list.getByRole('option', { name: new RegExp(`${name} selected`) }).click();
  await list.getByRole('option', { name: /countries outside the EU/i }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('From month')).toHaveValue('2024-01');
  await expect(page.getByLabel('To month')).toHaveValue('2026-09');
  await page.getByRole('button', { name: 'Show data' }).click();

  const [rows = []] = expected([
    [
      'trade_rows',
      {
        codes: '7606',
        partners: 'extra_eu',
        reporter: 'EU27_2020',
        flow: '1',
        first: '2024-01-01',
        last: LATEST,
      },
    ],
  ]);
  expect(rows.length).toBeGreaterThan(5_000);
  const results = page.getByRole('region', { name: 'Results' });
  await expect(results.getByText(`${rows.length.toLocaleString('en-GB')} rows`)).toBeVisible();
  await expect(results.getByRole('gridcell').first()).toBeVisible();

  const download = async (name: string) => {
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name, exact: true }).click();
    return saved(waiting, info);
  };
  const csv = await download('CSV');
  expect(csv).toMatch(/Data_7606_EU27_Imports_2026-09\.csv$/);
  const lines = readFileSync(csv, 'utf8').trimEnd().split('\r\n');
  expect(lines).toHaveLength(rows.length + 1);
  expect(lines[1]?.split(',')[0]).toBe(rows[0]?.period);
  const excel = await download('Excel');
  console.log(python('check_data.py', excel, csv));

  await results.getByRole('radio', { name: 'Chart' }).check();
  await expect(results.getByRole('img', { name: /^Chart:/ })).toBeVisible();

  await page.getByRole('button', { name: 'Open as report' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^CN8 breakdown/);
  await expect(page.getByLabel('Heading')).toHaveValue('7606');
  await expect(page.getByLabel('Reporter')).toHaveValue('EU27_2020');
  await expect(page.getByRole('radio', { name: 'Imports' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Extra-EU' })).toBeChecked();
  await ready(page);
  await expect(page.getByRole('table').first()).toBeVisible();
});

test('copied queries run in DuckDB, and give the figures of the report', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, '/analysis/division_summary?group=extrusions');
  await page.getByRole('button', { name: 'Copy query' }).click();
  await expectMessage(page, /^Copied/);
  const sql = await page.evaluate(() => navigator.clipboard.readText());
  const [rows = []] = expected([summary('7604,7608')]);
  expect(JSON.parse(python('run_copied.py', sql))).toEqual(rows.at(-1));
});

test('a chart is saved as a picture', async ({ page }, info) => {
  await open(page, '/analysis/supplier_destinations');
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Save the chart/ }).click();
  const picture = readFileSync(await saved(waiting, info));
  expect(picture.subarray(1, 4).toString()).toBe('PNG');
  expect(picture.readUInt32BE(16)).toBeGreaterThan(1500);
});
