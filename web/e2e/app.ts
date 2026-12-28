/** What every browser test of the app needs. The tests use the production build and figures from sql/tests/fixture. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import {
  test as base,
  expect,
  type BrowserContext,
  type Download,
  type Page,
  type TestInfo,
} from '@playwright/test';

export { expect };
export const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
export const REPO = here('../..');
export const SITE = here('../test-data/site');
/** The app: the build on this computer, or the real site with APP_URL=https://… */
export const APP = process.env.APP_URL ?? 'http://localhost:4173';
const HOST = new URL(APP).host;
const BASE = 'https://jonbeshahmadzai.github.io/EA_APP/base/v1/';
export const EUROSTAT = 'https://ec.europa.eu/**';
export const THEMES = ['light', 'dark'] as const;
export const LATEST = '2026-09-01';

/** Requests to other servers than the app's own. */
export interface Outside {
  hosts: Set<string>;
  /** Set to make every request to the shared base fail. */
  down: boolean;
  /** Files of the shared base that were asked for. */
  files: string[];
  /** What the security rules of render.yaml refused. */
  refused: string[];
}

/** Answers for the shared base from the test figures. No test reaches another server, except `@live` ones. */
export async function prepare(
  context: BrowserContext,
  { onboarded = true, live = false } = {},
): Promise<Outside> {
  const outside: Outside = { hosts: new Set(), down: false, files: [], refused: [] };
  context.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) outside.refused.push(message.text());
  });
  context.on('request', (request) => {
    const { host, protocol } = new URL(request.url());
    if (protocol.startsWith('http') && host !== HOST) outside.hosts.add(host);
  });
  if (!live)
    await context.route(
      ({ host, hostname }) => host !== HOST && hostname !== 'localhost',
      (route) => route.abort(),
    );
  await context.route(`${BASE}**`, (route) => {
    const path = route.request().url().slice(BASE.length);
    if (outside.down) return route.abort();
    outside.files.push(path);
    return route.fulfill({
      body: readFileSync(join(SITE, path)),
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  if (onboarded)
    await context.addInitScript(() => {
      localStorage.setItem('onboarded', 'yes');
    });
  return outside;
}

export const test = base.extend<{ outside: Outside; onboarded: boolean; live: boolean }>({
  onboarded: [true, { option: true }],
  live: [false, { option: true }],
  outside: [
    async ({ context, onboarded, live }, use) => {
      const outside = await prepare(context, { onboarded, live });
      await use(outside);
      expect(outside.refused).toEqual([]);
    },
    { auto: true },
  ],
});

export async function useTheme(page: Page, theme: string) {
  await page.addInitScript((theme) => {
    localStorage.setItem('theme', theme);
  }, theme);
}

/** The page has its figures, fonts and charts, and the workspace is open. */
export async function ready(page: Page) {
  await expect(page.locator('#main h1').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^(Loading|Running|Preparing|Opening) ?.*…$/)).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(page.locator('[aria-busy=true]')).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
}

/** Opens a page, and waits until its figures are there. */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await ready(page);
}

export async function expectAccessible(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');
  expect(
    bad.map(({ id, nodes }) => `${id}: ${nodes[0]?.html ?? ''} ${nodes[0]?.failureSummary ?? ''}`),
    name,
  ).toEqual([]);
}

export type Figures = Record<string, string | number | boolean | null>;
export type Question = [view: string, parameters: Record<string, string | number>];
/** The rows that the app should show, from the same queries in Python. */
export const expected = (questions: Question[]) =>
  JSON.parse(
    execFileSync('uv', ['run', 'python', here('figures.py')], {
      cwd: REPO,
      input: JSON.stringify(questions),
      maxBuffer: 64_000_000,
    }).toString(),
  ) as Figures[][];

/** A report of partners, with the usual settings. */
export const summary = (codes: string, more: Record<string, string | number> = {}): Question => [
  'partner_summary',
  {
    latest: LATEST,
    codes,
    reporter: 'EU27_2020',
    flow: '1',
    partners: 'extra_eu',
    measure: 'qty_tonnes',
    top_n: 10,
    ...more,
  },
];

/** An amount as the app writes it. */
export const shown = (value: unknown, measure = 'qty_tonnes') =>
  value === null
    ? '–'
    : Math.round(Number(value) / (measure === 'value_eur' ? 1000 : 1)).toLocaleString('en-GB');

export async function saved(download: Promise<Download>, info: TestInfo) {
  const file = await download;
  const path = info.outputPath(file.suggestedFilename());
  await file.saveAs(path);
  return path;
}

export const python = (script: string, ...values: string[]) =>
  execFileSync('uv', ['run', 'python', here(script), ...values], {
    cwd: REPO,
    encoding: 'utf8',
  }).trim();

/** Whether the workspace is on disk: the message that the app shows afterwards. */
export const expectMessage = (page: Page, text: string | RegExp) =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible({ timeout: 15_000 });

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};
/** A folder as a website. Nothing is kept: a file that is removed is gone at once. */
export async function serve(folder: string, port: number): Promise<Server> {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    try {
      const body = readFileSync(join(folder, extname(pathname) ? pathname : 'index.html'));
      const type = TYPES[extname(pathname) || '.html'] ?? 'application/octet-stream';
      response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(port, resolve));
  return server;
}
