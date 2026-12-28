import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import {
  blockFindings,
  detailFindings,
  focusFindings,
  trendFindings,
  type Context,
  type Finding,
} from '../src/analysis/findings';
import { formatAmount, formatChange, formatShare } from '../src/analysis/format';
import { labels, monthLabel, ytdName } from '../src/analysis/labels';
import type { Row, ViewName } from '../src/analysis/queries';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const REPO = here('../..');

interface Case {
  name: string;
  view: ViewName;
  parameters: Record<string, string | number>;
}
interface Result {
  name: string;
  rows: Row[];
  labels: Record<string, string>;
}

const cases = JSON.parse(readFileSync(here('../../sql/tests/cases.json'), 'utf8')) as Case[];
let python: Result[];
let server: ViteDevServer;

test.beforeAll(async () => {
  const output = execFileSync('uv', ['run', 'python', 'pipeline/scripts/run_view_cases.py'], {
    cwd: REPO,
    maxBuffer: 64_000_000,
  });
  python = JSON.parse(output.toString()) as Result[];
  // The app doesn't show reports yet, so the browser loads the modules themselves.
  server = await createServer({
    root: here('..'),
    logLevel: 'error',
    server: { port: 4175, strictPort: true },
  });
  await server.listen();
});
test.afterAll(() => server.close());

test('every query gives the same rows in Python and in the browser', async ({ page }) => {
  test.setTimeout(90_000);
  // An empty page: the app itself would start its own checks.
  const url = 'http://localhost:4175/empty.html';
  await page.route(url, (route) => route.fulfill({ contentType: 'text/html', body: '<html>' }));
  await page.goto(url);
  const browser = await page.evaluate(
    async ({ cases, fixture }) => {
      // Paths of the dev server, not of this file.
      const load = (path: string) => import(/* @vite-ignore */ path) as Promise<unknown>;
      const { startDuckDB, ownExtensionsSql } = (await load(
        '/src/database/duckdb.ts',
      )) as typeof import('../src/database/duckdb');
      const { runView } = (await load(
        '/src/analysis/queries.ts',
      )) as typeof import('../src/analysis/queries');
      const db = await startDuckDB();
      const connection = await db.connect();
      await connection.query(ownExtensionsSql());
      for (const name of ['facts', 'geo', 'products', 'divisions']) {
        const response = await fetch(`${fixture}/${name}.parquet`);
        await db.registerFileBuffer(
          `${name}.parquet`,
          new Uint8Array(await response.arrayBuffer()),
        );
        await connection.query(`CREATE VIEW ${name} AS FROM read_parquet('${name}.parquet')`);
      }
      const results = [];
      for (const { view, parameters } of cases) {
        results.push(await runView(connection, view, parameters));
      }
      const [version] = (await connection.query('SELECT version() AS v')).toArray() as {
        v: string;
      }[];
      return { results, version: version?.v };
    },
    { cases, fixture: `/@fs${REPO}sql/tests/fixture` },
  );

  console.log(`DuckDB ${String(browser.version)} in the browser, ${String(cases.length)} cases`);
  expect(python.map((result) => result.name)).toEqual(cases.map((c) => c.name));
  cases.forEach(({ name }, index) => {
    expect(browser.results[index], name).toEqual(python[index]?.rows);
  });
  expect(python.reduce((sum, result) => sum + result.rows.length, 0)).toBeGreaterThan(1000);
});

test('headers are the same in Python and in the browser', () => {
  cases.forEach(({ name, parameters }, index) => {
    expect(labels(String(parameters.latest)), name).toEqual(python[index]?.labels);
  });
});

/** Every text that the table of a report shows. */
function shown(rows: Row[], { latest, measure }: Context, view: ViewName): Set<string> {
  const texts = new Set<string>();
  const add = (text: string) => {
    for (const number of numbersIn(text)) texts.add(number);
  };
  if (view === 'monthly_trend') {
    for (const row of rows) add(String(row.period).slice(0, 4));
    add(ytdName(latest));
  } else if (view === 'partner_product_detail') {
    for (const row of rows) add(monthLabel(String(row.period)));
  } else {
    Object.values(labels(latest)).forEach(add);
  }
  for (const row of rows) {
    for (const [column, value] of Object.entries(row)) {
      if (typeof value !== 'number') continue;
      if (column.startsWith('pct_')) add(formatChange(value));
      else if (column.startsWith('share_')) add(formatShare(value));
      else if (column !== 'average_12_months' && column !== 'eur_per_tonne')
        add(formatAmount(value, column === 'amount' ? measure : amountMeasure(column, measure)));
    }
  }
  return texts;
}
const amountMeasure = (column: string, measure: Context['measure']) =>
  column === 'qty_tonnes' || column === 'value_eur' ? column : measure;

const numbersIn = (text: string) => text.match(/-?\d[\d,]*(?:\.\d+)?%?/g) ?? [];

function findingsOf(view: ViewName, rows: Row[], context: Context): Finding[] {
  switch (view) {
    case 'monthly_trend':
      return trendFindings(rows, context);
    case 'partner_product_detail':
      return detailFindings(rows, context);
    case 'country_focus':
      return focusFindings(rows, context);
    case 'cn8_breakdown': {
      // One set of findings per block.
      const blocks = Map.groupBy(rows, (row) => row.block);
      return [...blocks.values()].flatMap((block) => blockFindings(block, context, 'supplier'));
    }
    default:
      return blockFindings(rows, context, 'supplier');
  }
}

test('findings only contain numbers that their report shows', () => {
  let count = 0;
  cases.forEach(({ name, view, parameters }, index) => {
    const rows = python[index]?.rows ?? [];
    const context: Context = {
      latest: String(parameters.latest),
      measure: parameters.measure as Context['measure'],
      flow: parameters.flow === '1' ? 'import' : 'export',
    };
    const allowed = shown(rows, context, view);
    for (const { text } of findingsOf(view, rows, context)) {
      const numbers = numbersIn(text);
      expect(numbers.length, text).toBeGreaterThan(0);
      for (const number of numbers) expect(allowed, `${name}: ${text}`).toContain(number);
      expect(text, name).not.toMatch(/null|undefined|NaN|–\s*t\b/);
      count += numbers.length;
    }
  });
  console.log(`${String(count)} numbers checked`);
  expect(count).toBeGreaterThan(200);
});
