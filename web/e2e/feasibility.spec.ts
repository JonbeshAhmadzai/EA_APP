import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { startRangeServer } from './range-server';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const REPO = here('../..');
const PARQUET = here('../test-data/range-test.parquet');
const COMEXT = 'https://ec.europa.eu/**';

let rangeServer: Awaited<ReturnType<typeof startRangeServer>>;

test.beforeAll(async () => {
  if (!existsSync(PARQUET)) {
    execFileSync('uv', ['run', 'python', 'pipeline/scripts/make_range_test_file.py', PARQUET], {
      cwd: REPO,
    });
  }
  rangeServer = await startRangeServer(PARQUET, 4174);
});
test.afterAll(() => rangeServer.close());
test.beforeEach(() => {
  rangeServer.log.length = 0;
});

/**
 * Answers Comext with a recorded response, so ordinary runs never call Eurostat. Mocked responses
 * skip the browser's CORS check, so only the `@live` test proves that direct requests are allowed.
 */
async function mockComext(context: BrowserContext) {
  const body = readFileSync(here('fixtures/comext-7604-tr.csv'), 'utf8');
  await context.route(COMEXT, (route) =>
    route.fulfill({ body, headers: { 'access-control-allow-origin': '*' } }),
  );
}

async function expectPass(page: Page, id: string, detail: string | RegExp) {
  const line = page.getByTestId(id);
  await expect(line).not.toHaveAttribute('data-status', 'running', { timeout: 30_000 });
  await expect(line).toContainText(detail);
  await expect(line).toHaveAttribute('data-status', 'pass');
}

test.beforeEach(async ({ context }) => {
  // Not a first visit: the guide would cover the page.
  await context.addInitScript(() => {
    localStorage.setItem('onboarded', 'yes');
  });
});

test('every check passes, using only our own origin, the data host and Eurostat', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  const hosts = new Set<string>();
  page.on('pageerror', (e) => errors.push(e.message));
  context.on('request', (r) => {
    if (r.url().startsWith('http')) hosts.add(new URL(r.url()).host);
  });
  await mockComext(context);

  await page.goto('/checks');

  await expectPass(page, 'workspace', 'Earlier visits found: 0');
  await expectPass(page, 'parquet', 'Read 1,000 matching rows');
  await expectPass(page, 'comext', 'Direct request allowed');
  await expectPass(page, 'excel', 'Workbook built');
  expect(errors).toEqual([]);
  expect([...hosts].sort()).toEqual(['ec.europa.eu', 'localhost:4173', 'localhost:4174']);
});

test('Parquet is read with range requests, not a full download', async ({ page, context }) => {
  await mockComext(context);
  await page.goto('/checks');
  await expectPass(page, 'parquet', 'Read 1,000 matching rows');

  const gets = rangeServer.log.filter((r) => r.method === 'GET');
  const bytes = gets.reduce((sum, r) => sum + r.bytes, 0);
  console.log(
    `file ${String(rangeServer.size)} bytes; ${String(gets.length)} range GETs, ${String(bytes)} bytes`,
  );
  expect(rangeServer.size).toBeGreaterThan(20_000_000);
  expect(gets.length).toBeGreaterThan(0);
  expect(gets.every((r) => r.range)).toBe(true);
  expect(bytes).toBeLessThan(rangeServer.size / 10);
});

test('workspace data survives a reload and a browser restart', async ({ baseURL }, testInfo) => {
  const profile = testInfo.outputPath('profile');
  const open = async () => {
    const context = await chromium.launchPersistentContext(profile, { baseURL });
    await mockComext(context);
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto('/checks');
    return { context, page };
  };

  const first = await open();
  await expectPass(first.page, 'workspace', 'Earlier visits found: 0');
  await first.page.reload();
  await expectPass(first.page, 'workspace', 'Earlier visits found: 1');
  await first.context.close();

  const second = await open();
  await expectPass(second.page, 'workspace', 'Earlier visits found: 2');
  await second.context.close();
});

test('a second tab reports that the workspace is in use and leaves it intact', async ({
  page,
  context,
}) => {
  await mockComext(context);
  await page.goto('/checks');
  await expectPass(page, 'workspace', 'Earlier visits found: 0');

  const second = await context.newPage();
  await second.goto('/checks');
  const line = second.getByTestId('workspace');
  await expect(line).toHaveAttribute('data-status', 'fail', { timeout: 30_000 });
  console.log(await line.innerText());
  await second.close();

  await page.reload();
  await expectPass(page, 'workspace', 'Earlier visits found: 1');
});

test('the exported workbook opens in openpyxl with styles, formats and image', async ({
  page,
  context,
}, testInfo) => {
  await mockComext(context);
  await page.goto('/checks');
  const downloading = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download the sample Excel file' }).click();
  const file = testInfo.outputPath('sample.xlsx');
  await (await downloading).saveAs(file);

  const output = execFileSync('uv', ['run', 'python', here('check_xlsx.py'), file], {
    cwd: REPO,
    encoding: 'utf8',
  });
  console.log(output.trim());
});

test('Eurostat accepts a direct browser request', { tag: '@live' }, async ({ page }) => {
  const response = page.waitForResponse(COMEXT);
  await page.goto('/checks');
  await expectPass(page, 'comext', 'Direct request allowed');
  const headers = await (await response).allHeaders();
  console.log(`access-control-allow-origin: ${String(headers['access-control-allow-origin'])}`);
});
