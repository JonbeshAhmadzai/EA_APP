/** The main way to use the app: get data from Eurostat as a file, and plug a file into the analysis. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Page, TestInfo } from '@playwright/test';
import ExcelJS from 'exceljs';
import {
  EUROSTAT,
  expect,
  expectAccessible,
  expectMessage,
  here,
  open,
  python,
  ready,
  REPO,
  saved,
  shown,
  test,
  THEMES,
  useTheme,
  type Figures,
} from './app';

test.use({ viewport: { width: 1440, height: 900 } });

/** A real answer: 7604 and 7606, five partners, both flows, 2024-01 to 2026-09. */
const ANSWER = readFileSync(here('fixtures/comext-hs4-live.csv'), 'utf8');
const PARTNERS = ['China', 'Türkiye', 'Norway', 'Switzerland', 'United Kingdom'];

async function fetchData(page: Page) {
  const asked: string[] = [];
  await page.context().route(EUROSTAT, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ body: ANSWER, headers: { 'access-control-allow-origin': '*' } });
  });
  await open(page, '/extract');
  await page.getByRole('radio', { name: 'Both' }).check();
  await page.getByRole('button', { name: /^Partners / }).click();
  for (const name of PARTNERS) {
    await page.getByPlaceholder('Search by name or code').fill(name);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Get data from Eurostat' }).click();
  await expect(page.getByText('Live from Eurostat', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  return asked;
}

async function download(page: Page, name: string, info: TestInfo) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  return saved(waiting, info);
}

async function plugIn(
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
) {
  await page.getByLabel('Excel or CSV file').setInputFiles(file);
}
const csv = (name: string, lines: string[]) => ({
  name,
  mimeType: 'text/csv',
  buffer: Buffer.from(lines.join('\n')),
});

const ownFigures = (file: string, questions: [string, Record<string, string | number>][]) =>
  JSON.parse(
    execFileSync('uv', ['run', 'python', here('own_figures.py'), file], {
      cwd: REPO,
      input: JSON.stringify(questions),
      maxBuffer: 64_000_000,
    }).toString(),
  ) as Figures[][];

const YTD = {
  level: '4',
  flow: '1',
  reporter: 'EU27_2020',
  partners: 'all',
  products: 'all',
  measure: 'qty_tonnes',
  kind: 'ytd',
  first: '2024-01-01',
  last: '2026-01-01',
  top_n: 10,
  sort: 'amount',
};
const analysis = (page: Page, name: string) =>
  page.getByRole('group', { name: 'What kind of analysis?' }).getByRole('button', { name });
const cellsOf = (page: Page, name: string | RegExp) =>
  page
    .getByRole('table', { name })
    .locator('tbody tr')
    .evaluateAll((rows) =>
      rows.map((row) => [...row.querySelectorAll('th, td')].map((cell) => cell.textContent)),
    );

test('Data by HS4 to Excel and CSV, and the Excel file back to a report', async ({
  page,
}, info) => {
  const asked = await fetchData(page);
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain('/M.EU27_2020.CN+TR+NO+CH+GB.7604+7606.1+2.VALUE_IN_EUROS+');
  await expect(page.getByRole('gridcell').first()).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Description' })).toBeVisible();

  const withNames = await download(page, 'CSV file', info);
  expect(withNames).toMatch(/Eurostat_HS4_7604-7606_EU27_Imports-Exports_2024-01_2026-09\.csv$/);
  const [head = '', ...lines] = readFileSync(withNames, 'utf8').trimEnd().split('\r\n');
  expect(head.slice(1)).toBe(
    'period,reporter,reporter_name,partner,partner_name,flow,level,product,description,value_eur,qty_tonnes',
  );
  // One row for two figures of the answer.
  const figures = ANSWER.trimEnd().split(/\r?\n/).slice(1);
  expect(lines).toHaveLength(
    new Set(figures.map((line) => line.split(',').toSpliced(7, 1).slice(0, 8).join())).size,
  );
  await expect(page.getByText(`${String(lines.length)} rows`)).toBeVisible();

  await page.getByRole('checkbox', { name: 'With product descriptions' }).uncheck();
  await expect(page.getByRole('columnheader', { name: 'Description' })).toHaveCount(0);
  const plain = await download(page, 'CSV file', info);
  expect(readFileSync(plain, 'utf8').split('\r\n')[0]).not.toContain('description');
  const excel = await download(page, 'Excel file', info);

  // Plug the Excel file in.
  await page.getByRole('link', { name: 'Analysis', exact: true }).click();
  await plugIn(page, excel);
  await expect(page.getByRole('heading', { level: 1, name: /^Eurostat_HS4/ })).toBeVisible({
    timeout: 30_000,
  });
  await ready(page);
  for (const name of ['Total imports', 'Top partners: imports', 'Top products: imports'])
    await expect(page.getByRole('heading', { name })).toBeVisible();

  const [partners = [], balance = [], focus = []] = ownFigures(plain, [
    ['table', { ...YTD, by: 'partner' }],
    ['balance', { ...YTD, by: 'none' }],
    ['focus', { ...YTD, partner: 'TR' }],
  ]);
  await analysis(page, 'Top partners').click();
  await ready(page);
  const last = partners.filter(({ period }) => period === '2026-01-01');
  const table = await cellsOf(page, /^Top partners/);
  expect(table.map(([name]) => name)).toEqual(last.map(({ name }) => name));
  expect(table.map((cells) => cells[3])).toEqual(last.map(({ amount }) => shown(amount)));
  expect(table.map((cells) => cells[6])).toEqual(
    last.map(({ share_total: share }) => `${(Number(share) * 100).toFixed(1)}%`),
  );

  await analysis(page, 'Trade balance').click();
  await ready(page);
  expect((await cellsOf(page, /^Imports against exports$/)).map((cells) => cells[3])).toEqual(
    balance.map((row) => shown(row.balance)),
  );

  await analysis(page, 'Country focus').click();
  await page
    .getByRole('form', { name: 'Options' })
    .getByRole('button', { name: /^Country / })
    .click();
  await page.keyboard.type('Türkiye');
  await page.keyboard.press('Enter');
  await ready(page);
  expect((await cellsOf(page, 'Imports: products')).map((cells) => cells[2])).toEqual(
    focus.map(({ amount }) => shown(amount)),
  );
  const report = await download(page, 'Export to Excel', info);
  await expectMessage(page, /^Saved Analysis_Country-focus/);
  console.log(python('check_own.py', report, 'Imports products', shown(focus.at(-1)?.amount)));
});

test('Every analysis works on data straight from Eurostat', async ({ page }) => {
  await fetchData(page);
  await page.getByRole('button', { name: 'Analyse this data' }).click();
  await expect(
    page
      .getByRole('heading', { name: 'What kind of analysis?' })
      .or(page.getByRole('group', { name: 'What kind of analysis?' })),
  ).toBeVisible({ timeout: 30_000 });
  const group = page.getByRole('group', { name: 'What kind of analysis?' });
  for (const button of await group.getByRole('button').all()) {
    if (await button.isDisabled()) {
      await expect(button).toContainText('EU countries');
      continue;
    }
    await button.click();
    await ready(page);
    await expect(
      page.getByRole('region', { name: 'Results' }).getByRole('table').first(),
    ).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  // Pivot: products in rows, years in columns.
  await analysis(page, 'Pivot table').click();
  await page.getByLabel('In the rows').selectOption('Products');
  await page.getByLabel('In the columns').selectOption('Periods');
  await page.getByRole('checkbox', { name: 'With product descriptions' }).uncheck();
  await ready(page);
  const rows = await cellsOf(page, /^Product by period/);
  expect(rows.map(([name]) => name)).toEqual(['7606', '7604', 'Total']);
});

test('A file with other columns, and files that can’t be read', async ({ page }) => {
  await open(page, '/analysis/file');
  await plugIn(
    page,
    csv('mine.csv', [
      'Month;Country;HS code;Weight;Total value',
      '01/2025;Turkey;7604.29;1.234,5;4.000',
      '01/2026;Turkey;7604.29;2.469,0;8.000',
      '01/2026;China;7604.29;1.000,0;2.500',
      '13/2026;China;7604.29;1,0;2',
    ]),
  );
  await expect(page.getByText('Which column is which?')).toBeVisible();
  await expect(page.getByLabel('Month')).toHaveValue('Month');
  await page.getByLabel('Value', { exact: true }).selectOption('Total value');
  await page.getByLabel('All rows are').selectOption('Exports');
  await page.getByRole('button', { name: 'Make the report' }).click();
  await ready(page);
  await expect(page.getByText(/The file has 2 partners. Totals, shares and/)).toBeVisible();
  await expect(page.getByText(/1 row was left out, because the month can’t be read/)).toBeVisible();
  await analysis(page, 'Top partners').click();
  await ready(page);
  const [first] = await cellsOf(page, 'Top partners: exports');
  expect(first).toEqual(['Türkiye', '1,235', '2,469', '100.0%', '71.2%']);

  await page.getByRole('button', { name: 'Another file' }).click();
  await plugIn(page, {
    name: 'broken.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('no'),
  });
  await expect(page.getByRole('alert')).toContainText('This Excel file can’t be read');
  await plugIn(page, csv('other.csv', ['a,b', '1,2']));
  await expect(page.getByText('Which column is which?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make the report' })).toBeDisabled();
});

test('A file never gives wrong figures in silence', async ({ page }) => {
  const total = async () => {
    await expect(page.getByRole('heading', { name: 'Total imports' })).toBeVisible({
      timeout: 20_000,
    });
    await ready(page);
    return (await cellsOf(page, 'Total imports')).map((cells) => cells.slice(0, 3));
  };
  const next = () => page.getByRole('button', { name: 'Another file' }).click();
  const head = 'Year,Country,HS code,Flow,';
  await open(page, '/analysis/file');

  // Thousands of euros.
  await plugIn(
    page,
    csv('scale.csv', [
      `${head}Value (€ '000)`,
      '2025,China,7604,Import,6000',
      '2025,Türkiye,7604,Import,3000',
    ]),
  );
  expect(await total()).toEqual([['2025', '9,000', '']]);
  await next();

  // Another level for each country and year: all of the trade counts.
  await plugIn(
    page,
    csv('levels.csv', [
      `${head}Tonnes`,
      '2024,China,7606,Import,5000',
      '2025,China,76061110,Import,6000',
      '2025,Türkiye,7606,Import,3000',
    ]),
  );
  expect(await total()).toEqual([
    ['2024', '5,000', ''],
    ['2025', '9,000', '80.0%'],
  ]);
  await page.getByRole('radio', { name: 'CN8' }).check();
  await expect(
    page.getByText(/57.1% of the trade in your file isn’t split into CN8 codes \(7606\)/),
  ).toBeVisible();
  await next();

  // A missing year is not a year without trade.
  await plugIn(
    page,
    csv('gap.csv', [
      `${head}Tonnes`,
      '2023,China,7606,Import,5000',
      '2025,China,7606,Import,6000',
      '2025,World total,7606,Import,6000',
    ]),
  );
  expect(await total()).toEqual([
    ['2023', '5,000', ''],
    ['2025', '6,000', ''],
  ]);
  await expect(page.getByText(/no rows for 2024/)).toBeVisible();
  await next();

  // "500.000" is half a million in Germany.
  await plugIn(
    page,
    csv('german.csv', [
      'Year;Country;HS code;Flow;Value EUR',
      '2025;China;7604;Import;500.000',
      '2025;Türkiye;7604;Import;100.000',
    ]),
  );
  await expect(page.getByText(/The figure “100.000” can mean two things/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make the report' })).toBeDisabled();
  await page.getByLabel('Decimal sign').selectOption('Comma: 100.000 is 100000');
  await page.getByRole('button', { name: 'Make the report' }).click();
  expect(await total()).toEqual([['2025', '600', '']]);
  await next();

  // English signs, with the names that the app itself uses: Excel saves a CSV the way it shows the figures.
  await plugIn(
    page,
    csv('english.csv', [
      'period,partner,product,flow,value_eur,qty_tonnes',
      '2025,CN,7604,1,"500,000",52.500',
      '2025,TR,7604,1,"600,000",61.250',
    ]),
  );
  await expect(page.getByText(/The figure “500,000” can mean two things/)).toBeVisible();
  await page.getByLabel('Decimal sign').selectOption('Dot: 500,000 is 500000, 52.500 is 52.5');
  await page.getByRole('button', { name: 'Make the report' }).click();
  expect(await total()).toEqual([['2025', '114', '']]);
  await page.getByRole('radio', { name: '€ thousand' }).check();
  expect(await total()).toEqual([['2025', '1,100', '']]);
});

test('Files with several sheets, a line for Excel, and totals among the reporters', async ({
  page,
}) => {
  await open(page, '/analysis/file');
  const workbook = new ExcelJS.Workbook();
  const head = ['Year', 'Country', 'HS code', 'Flow', 'Tonnes'];
  workbook.addWorksheet('2025').addRows([head, [2025, 'China', 7604, 'Import', 1.234]]);
  workbook.addWorksheet('2024').addRows([head, [2024, 'China', 7604, 'Import', 5]]);
  await plugIn(page, {
    name: 'sheets.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
  });
  await expect(
    page.getByText('Only the sheet “2025” is read. The file also has 2024.'),
  ).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Another file' }).click();

  await plugIn(
    page,
    csv('reporters.csv', [
      'sep=;',
      'Year;Reporter;Country;HS code;Flow;Tonnes',
      '2025;EU27 total;China;76061110;Import;100',
      '2025;Germany;China;76061110;Import;60',
      '2025;France;China;76061110;Import;39.98',
      '2025;France;China;7604;Import;0.02',
    ]),
  );
  await ready(page);
  await analysis(page, 'EU countries').click();
  await ready(page);
  const rows = await cellsOf(page, 'Top EU countries: imports');
  expect(rows.slice(0, 2).map(([name, tonnes]) => [name, tonnes])).toEqual([
    ['Germany', '60'],
    ['France', '40'],
  ]);
  // Even a small part that a level leaves out is named.
  await expect(page.getByRole('radio', { name: 'CN8' })).toBeChecked();
  await expect(
    page.getByText(/A small part of the trade in your file isn’t split into CN8 codes \(7604\)/),
  ).toBeVisible();
});

for (const theme of THEMES)
  test(`accessible: get data and analyse, ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme);
    await fetchData(page);
    await expect(page.getByRole('gridcell').first()).toBeVisible();
    await expectAccessible(page, 'get data');
    await page.screenshot({ path: info.outputPath('get-data.png') });
    await page.getByRole('button', { name: 'Analyse this data' }).click();
    await ready(page);
    await expect(page.getByRole('heading', { name: 'Total imports' })).toBeVisible();
    await expectAccessible(page, 'analysis');
    await page.screenshot({ path: info.outputPath('analysis.png'), fullPage: true });
  });

test.describe('live', () => {
  test.use({ live: true });
  test('each product level from Eurostat', { tag: '@live' }, async ({ page }) => {
    test.setTimeout(240_000);
    await open(page, '/extract');
    await page.getByLabel('From month').fill('2026-08');
    await page.getByLabel('To month').fill('2026-08');
    for (const [level, code] of [
      ['CN8', /^7604\d{4}$/],
      ['HS6', /^7604\d{2}$/],
      ['HS4', /^7604$/],
      ['HS2', /^76$/],
    ] as const) {
      await page.getByRole('radio', { name: level }).check();
      await page.getByRole('button', { name: 'Get data from Eurostat' }).click();
      await expect(page.getByRole('heading', { name: new RegExp(`^${level}:`) })).toBeVisible({
        timeout: 60_000,
      });
      await expect(page.getByRole('gridcell', { name: code }).first()).toBeVisible();
    }
  });
});
