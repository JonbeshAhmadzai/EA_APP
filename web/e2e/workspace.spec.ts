/** What people keep in their browser: after a restart, from a backup, without a connection and in a second tab. */
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { preview } from 'vite';
import {
  EUROSTAT,
  expect,
  expectAccessible,
  expectMessage,
  here,
  open,
  prepare,
  python,
  ready,
  saved,
  serve,
  shown,
  test,
} from './app';

const ANSWER = here('fixtures/comext-76042910-cn.csv');

/** Answers with a recorded response of Eurostat. The query must be the one that was recorded. */
async function mockEurostat(context: BrowserContext) {
  const asked: string[] = [];
  await context.route(EUROSTAT, (route) => {
    asked.push(route.request().url());
    return route.fulfill({
      body: readFileSync(ANSWER, 'utf8'),
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  return asked;
}

const PULL = '/explorer?products=76042910&partners=CN&from=2015-01&to=2020-12';
const PULL_NAME = 'EU27 imports from China: 76042910, Jan 2015 to Dec 2020';
async function extract(page: Page) {
  await open(page, PULL);
  await page.getByRole('button', { name: 'Extract from Eurostat' }).click();
  await page.getByRole('button', { name: 'Extract', exact: true }).click();
  await expectMessage(page, 'Saved in your workspace.');
}

async function savePreset(page: Page, name: string) {
  await page.getByRole('button', { name: 'Save as preset' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Save preset' }).click();
  await expectMessage(page, 'Preset saved.');
}

async function restore(page: Page, path: string) {
  await page.getByRole('button', { name: 'Restore a backup' }).click();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a backup file' }).click();
  await (await choosing).setFiles(path);
}

async function writeNote(page: Page, text: string) {
  await page.getByRole('link', { name: 'Workspace' }).click();
  await page.getByRole('textbox', { name: 'Notes' }).fill(text);
  // Saved after half a second. Another page and back shows what the database has.
  await page.waitForTimeout(1500);
}

test('presets, notes and sentences are there after the browser restarts', async ({
  baseURL,
}, info) => {
  const profile = info.outputPath('profile');
  const start = async () => {
    const context = await chromium.launchPersistentContext(profile, { baseURL });
    await prepare(context);
    return { context, page: context.pages()[0] ?? (await context.newPage()) };
  };
  const first = await start();
  await open(first.page, '/analysis/division_summary?group=scrap&measure=value_eur');
  await savePreset(first.page, 'My scrap');
  await first.page.getByRole('button', { name: 'Edit sentence 1', exact: true }).click();
  await first.page.getByLabel('Sentence', { exact: true }).fill('My own words.');
  await first.page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(first.page.getByRole('button', { name: /My own words/ })).toBeVisible();
  await writeNote(first.page, 'Check February for Türkiye');
  await first.context.close();

  const second = await start();
  await open(second.page, '/workspace');
  await expect(second.page.getByRole('textbox', { name: 'Notes' })).toHaveValue(
    'Check February for Türkiye',
  );
  await second.page.getByRole('link', { name: 'Presets' }).click();
  await second.page.getByRole('link', { name: 'My scrap', exact: true }).click();
  await expect(second.page.getByLabel('Product group')).toHaveValue('scrap');
  await expect(second.page.getByRole('radio', { name: '€ thousand' })).toBeChecked();
  await expect(second.page.getByRole('button', { name: /My own words/ })).toBeVisible();
  await second.context.close();
});

test('an extract of months outside the shared base is kept, marked, and used in the reports', async ({
  page,
  context,
}) => {
  const asked = await mockEurostat(context);
  // Without it, the app says what is missing. It never shows a total that is too low.
  await open(page, '/analysis/partner_product_detail?from=2016');
  await expect(page.getByText('The app has no figures before Jan 2021')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);

  await extract(page);
  expect(asked).toHaveLength(1);
  const results = page.getByRole('region', { name: 'Results' });
  await expect(results.getByText('My pull')).toBeVisible();
  const today = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  await expect(results.getByText(today.format(new Date()))).toBeVisible();
  await expect(results.getByText('72 rows')).toBeVisible();
  // 100 kg become tonnes.
  const recorded = /QUANTITY_IN_100KG,2020-12,([\d.]+)/.exec(readFileSync(ANSWER, 'utf8'))?.[1];
  await expect(results.getByRole('row', { name: /Dec 2020/ })).toContainText(
    shown(Number(recorded) / 10),
  );

  await page.getByRole('link', { name: 'Workspace' }).click();
  const pulls = page.getByRole('table', { name: 'Data extracted from Eurostat' });
  await expect(pulls.getByRole('row', { name: PULL_NAME })).toContainText('My pull');

  // The same months in a report, next to those of the shared base.
  await open(page, '/analysis/partner_product_detail?from=2016');
  await expect(page.getByRole('table').first()).toBeVisible();
  await expect(page.getByText('My pull')).toBeVisible();
  await expect(page.locator('main footer')).toContainText(
    'Months before Jan 2021 come from your own extracts',
  );

  await page.getByRole('link', { name: 'Workspace' }).click();
  await page.getByRole('button', { name: `Delete ${PULL_NAME}` }).click();
  await page.getByRole('button', { name: 'Delete data' }).click();
  await expect(page.getByText('Nothing extracted yet')).toBeVisible();
  await open(page, '/analysis/partner_product_detail?from=2016');
  await expect(page.getByText('The app has no figures before Jan 2021')).toBeVisible();
});

test('when Eurostat fails, the app says so and saves nothing', async ({ page, context }) => {
  for (const [status, body, title] of [
    [413, '<S:Fault><faultstring>Too many</faultstring></S:Fault>', 'Eurostat refused this query'],
    [200, '<?xml version="1.0"?><footer/>', 'Eurostat put this query in a queue'],
    [200, 'a,b\n1,2\n', 'Eurostat answered in an unknown format'],
  ] as const) {
    await context.unroute(EUROSTAT);
    await context.route(EUROSTAT, (route) =>
      route.fulfill({ status, body, headers: { 'access-control-allow-origin': '*' } }),
    );
    await open(page, PULL);
    await page.getByRole('button', { name: 'Extract from Eurostat' }).click();
    await page.getByRole('button', { name: 'Extract', exact: true }).click();
    await expect(page.getByText(title)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  }
  await open(page, '/workspace');
  await expect(page.getByText('Nothing extracted yet')).toBeVisible();
});

test('a backup brings everything back after the browser is cleared', async ({
  page,
  context,
}, info) => {
  await mockEurostat(context);
  await extract(page);
  await open(page, '/analysis/monthly_trend');
  await savePreset(page, 'My trend');
  await writeNote(page, 'Kept in the backup');
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up' }).click();
  const file = await saved(waiting, info);
  expect(file).toMatch(/workspace-\d{8}\.duckdb$/);

  // Clear site data, as in the settings of the browser. The page must not hold the files open.
  await page.goto('about:blank');
  const session = await context.newCDPSession(page);
  const origin = new URL(info.project.use.baseURL ?? '').origin;
  await session.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' });
  await open(page, '/workspace');
  await expect(page.getByText('Nothing extracted yet')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveValue('');

  await restore(page, file);
  await expectMessage(page, 'Your workspace is restored.');
  const everything = async () => {
    await expect(page.getByRole('row', { name: PULL_NAME })).toContainText('My pull');
    await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveValue('Kept in the backup');
    await page.getByRole('link', { name: 'Presets' }).click();
    await expect(page.getByRole('link', { name: 'My trend', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Workspace' }).click();
  };
  await everything();
  // The pull has its rows and its query, not only its name.
  await page.getByRole('button', { name: PULL_NAME, exact: true }).click();
  await expect(page.getByText('72 rows')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Products 76042910' })).toBeVisible();
  await page.getByRole('link', { name: 'Workspace' }).click();

  // Wrong files change nothing.
  const whole = readFileSync(file);
  for (const [name, content] of [
    ['start.duckdb', whole.subarray(0, 5000)],
    ['half.duckdb', whole.subarray(0, whole.length / 2)],
    ['text.duckdb', Buffer.from('not a database')],
    [
      'zeros.duckdb',
      Buffer.concat([whole.subarray(0, 12_288), Buffer.alloc(whole.length - 12_288)]),
    ],
  ] as const) {
    const wrong = info.outputPath(name);
    writeFileSync(wrong, content);
    await restore(page, wrong);
    await expectMessage(page, /This is not a backup of this app.*Nothing was changed/);
    await everything();
  }
  await page.reload();
  await ready(page);
  await everything();
});

test('without a connection, everything that was opened before still works', async ({
  page,
  outside,
}) => {
  const server = await preview({
    root: here('..'),
    preview: { port: 4178, strictPort: true },
    logLevel: 'error',
  });
  const url = 'http://localhost:4178';
  let running = true;
  const stop = async () => {
    if (!running) return;
    running = false;
    // Browsers keep connections open.
    if ('closeAllConnections' in server.httpServer) server.httpServer.closeAllConnections();
    await server.close();
  };
  try {
    await open(page, `${url}/analysis/division_summary?group=extrusions`);
    const total = page.getByRole('row', { name: /^Total/ }).first();
    const figures = String(await total.textContent());
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    // No server at all: not for the app, not for the figures.
    await stop();
    outside.down = true;
    await open(page, `${url}/analysis/division_summary?group=extrusions`);
    await expect(page.getByText('Offline: cached data')).toBeVisible();
    await expect(total).toHaveText(figures);
    await expectAccessible(page, 'offline');
    // The files on this computer also answer other settings.
    await page.getByRole('radio', { name: 'Exports' }).check();
    await ready(page);
    await expect(total).not.toHaveText(figures);
    await expect(page.getByRole('img', { name: /^Chart:/ })).toBeVisible();
    // Pages that were not opened before.
    await page.getByRole('link', { name: 'Code browser' }).click();
    await expect(page.getByRole('table').first()).toBeVisible();
    // Figures that are not here: a message, and nothing else.
    await page.goto(`${url}/analysis/cn8_breakdown?heading=8708`);
    await expect(page.getByText('These figures are not in this browser yet')).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
  } finally {
    await stop();
  }
});

test('a second tab leaves the workspace alone, and says so', async ({ page, context }, info) => {
  test.setTimeout(90_000);
  await open(page, '/analysis/extra_intra');
  await savePreset(page, 'From the first tab');
  const second = await context.newPage();
  await open(second, '/presets');
  await expect(second.getByText('The app is already open in another tab')).toBeVisible();
  await expect(second.getByText('No presets yet')).toBeVisible();
  // What was made here can be kept in a file, more than once.
  await open(second, '/analysis/monthly_trend');
  await savePreset(second, 'From the second tab');
  await second.getByRole('link', { name: 'Workspace' }).click();
  let file = '';
  for (let time = 0; time < 2; time += 1) {
    const waiting = second.waitForEvent('download');
    await second.getByRole('button', { name: 'Back up' }).click();
    file = await saved(waiting, info);
  }
  await open(second, '/analysis/extra_intra');
  await expect(second.getByRole('table').first()).toBeVisible();
  await second.close();
  await page.reload();
  await ready(page);
  await page.getByRole('link', { name: 'Presets' }).click();
  await expect(page.getByRole('link', { name: 'From the first tab' })).toBeVisible();
  // The backup of the other tab is a real one.
  await page.getByRole('link', { name: 'Workspace' }).click();
  await restore(page, file);
  await expectMessage(page, 'Your workspace is restored.');
  await page.getByRole('link', { name: 'Presets' }).click();
  await expect(page.getByRole('link', { name: 'From the second tab' })).toBeVisible();
});

test('months newer than the shared base come with a warning, also in the files', async ({
  page,
  context,
}, info) => {
  // An answer with October, but nothing for November yet.
  const answer = readFileSync(ANSWER, 'utf8')
    .replace(/^.*,20(?!20-1[01]).*\r?\n/gm, '')
    .replaceAll('2020-10', '2026-09')
    .replaceAll('2020-11', '2026-10');
  await context.route(EUROSTAT, (route) =>
    route.fulfill({ body: answer, headers: { 'access-control-allow-origin': '*' } }),
  );
  const newest = '/explorer?products=76042910&partners=CN&from=2026-09&to=2026-11';
  await open(page, newest);
  await page.getByRole('button', { name: 'Extract from Eurostat' }).click();
  await page.getByRole('button', { name: 'Extract', exact: true }).click();
  await expect(page.getByText('Incomplete months')).toBeVisible();
  await expect(page.getByText(/no figures yet after Oct 2026/)).toBeVisible();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Excel', exact: true }).click();
  const file = await saved(waiting, info);
  expect(file).toContain('2026-11-incomplete.xlsx');
  expect(python('metadata.py', file)).toContain('Months after Sep 2026 are not complete');
  // November is still missing, October is not.
  await open(page, newest);
  await expect(page.getByText('Some of these months are not in the app')).toBeVisible();
  await open(page, newest.replace('2026-11', '2026-10'));
  await expect(page.getByText('Incomplete months')).toBeVisible();
  await expect(page.getByText('2 rows')).toBeVisible();
});

test('a tab that is still open works after a new version', async ({ page, context }, info) => {
  const root = info.outputPath('version');
  cpSync(here('../dist'), join(root, 'dist'), { recursive: true });
  const server = await serve(join(root, 'dist'), 4179);
  const url = 'http://localhost:4179';
  try {
    await open(page, `${url}/help`);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    // The new version has no file of the old Data explorer.
    const worker = join(root, 'dist/sw.js');
    const [old = ''] = /\/assets\/Explorer-[^"]+\.js/.exec(readFileSync(worker, 'utf8')) ?? [];
    expect(old).not.toBe('');
    rmSync(join(root, 'dist', old));
    writeFileSync(
      worker,
      readFileSync(worker, 'utf8').replace(`"${old}",`, '').replace('const CACHE = `app-', '$&2:'),
    );
    const index = join(root, 'dist/index.html');
    writeFileSync(
      index,
      readFileSync(index, 'utf8').replace('</head>', '<meta name="version" content="2"></head>'),
    );
    const second = await context.newPage();
    await second.goto(`${url}/help`);
    // Until the new version has taken over, and has cleaned up.
    await expect
      .poll(
        () =>
          second.evaluate(async () => {
            const worker = await navigator.serviceWorker.ready;
            const names = await caches.keys();
            return (
              names.some((name) => name.startsWith('app-2:')) &&
              !worker.installing &&
              !worker.waiting &&
              worker.active?.state === 'activated'
            );
          }),
        { timeout: 20_000 },
      )
      .toBe(true);
    expect((await fetch(url + old)).status).toBe(404);
    await second.close();
    await page.getByRole('link', { name: 'Data explorer' }).first().click();
    await expect(page.getByRole('gridcell').first()).toBeVisible({ timeout: 20_000 });
    // Without a connection, the new version opens, and not the one that is kept for open tabs.
    server.closeAllConnections();
    server.close();
    await page.goto(`${url}/help`);
    await expect(page.locator('meta[name=version]')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test.describe('directly from Eurostat', () => {
  test.use({ live: true });
  test('an extract', { tag: '@live' }, async ({ page }) => {
    test.setTimeout(150_000);
    await open(page, PULL);
    const answer = page.waitForResponse(EUROSTAT);
    await page.getByRole('button', { name: 'Extract from Eurostat' }).click();
    await page.getByRole('button', { name: 'Extract', exact: true }).click();
    const headers = await (await answer).allHeaders();
    console.log(`access-control-allow-origin: ${String(headers['access-control-allow-origin'])}`);
    await expect(page.getByText('My pull')).toBeVisible({ timeout: 130_000 });
    await expect(page.getByText('72 rows')).toBeVisible();
  });
});
