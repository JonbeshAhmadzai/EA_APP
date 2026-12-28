import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import {
  blockFindings,
  detailFindings,
  focusFindings,
  totalsFindings,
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
  /** Only for reports: queries of Data explorer have no latest month. */
  labels: Record<string, string> | null;
}

const cases = JSON.parse(readFileSync(here('../../sql/tests/cases.json'), 'utf8')) as Case[];
// One server for the whole file.
test.describe.configure({ mode: 'default' });
let python: Result[];
let server: ViteDevServer;

test.beforeAll(async () => {
  const output = execFileSync('uv', ['run', 'python', 'pipeline/scripts/run_view_cases.py'], {
    cwd: REPO,
    maxBuffer: 64_000_000,
  });
  python = JSON.parse(output.toString()) as Result[];
  // This test compares every query, also those that no page shows. So the browser loads the modules themselves.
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
    if (!parameters.latest) return;
    expect(labels(String(parameters.latest)), name).toEqual(python[index]?.labels);
  });
});

const PARTNERS: Record<string, string> = {
  CN: 'China',
  NO: 'Norway',
  OM: 'Oman',
  TR: 'Türkiye',
};

function contextOf({ parameters }: Case): Context {
  const { latest, measure, flow, partner, partners } = parameters;
  const name = partner === undefined ? undefined : PARTNERS[partner];
  return {
    latest: String(latest),
    measure: measure as Context['measure'],
    flow: flow === '1' ? 'import' : 'export',
    trade: name ? { partner: name } : { partners: partners as 'extra_eu' | 'intra_eu' | 'all' },
  };
}

/** The tables of a report with their findings. Report D has one set per block. */
function findingsOf(view: ViewName, rows: Row[], context: Context): [Row[], Finding[]][] {
  switch (view) {
    case 'monthly_trend':
      return [[rows, trendFindings(rows, context)]];
    case 'partner_product_detail':
      return [[rows, detailFindings(rows, context)]];
    case 'country_focus':
      return [[rows, focusFindings(rows, context)]];
    case 'extra_intra_totals':
      return [[rows, totalsFindings(rows, context)]];
    default: {
      const blocks = Map.groupBy(rows, (row) => row.block);
      return [...blocks.values()].map((block) => [block, blockFindings(block, context)]);
    }
  }
}

/** A cell as the table shows it, with its unit, made without the code of the findings. */
function display(row: Row | undefined, column: string, { measure }: Context): string {
  const value = row?.[column];
  expect(typeof value === 'number' || value === null, column).toBe(true);
  const number = value as number | null;
  if (column.startsWith('pct_')) return formatChange(number);
  if (column.startsWith('share_')) return formatShare(number);
  const amount = formatAmount(number, measure);
  return measure === 'value_eur' ? `€${amount} thousand` : `${amount} t`;
}

/** The periods that a cell is about. A change is about two. */
function periodsOf(row: Row | undefined, column: string, latest: string): string[] {
  const header = labels(latest);
  if (column === 'amount') return [`${ytdName(latest)} ${String(row?.period)}`];
  if (column === 'qty_tonnes' || column === 'value_eur') return [monthLabel(String(row?.period))];
  if (column === 'pct_year') return [header.y, header.y1];
  if (column === 'pct_ytd') return [header.ytd_current, header.ytd_prior];
  if (column === 'share_y') return [header.y];
  if (column === 'share_ytd') return [header.ytd_current];
  return [header[column as 'y']];
}

const PERIOD = /(?:(?:Jan–)?[A-Z][a-z]{2} |H1 )?\b20\d\d\b/g;

test('findings only say what the cells they refer to show', () => {
  let count = 0;
  cases.forEach((one, index) => {
    if (!one.parameters.latest) return;
    const context = contextOf(one);
    for (const [rows, findings] of findingsOf(one.view, python[index]?.rows ?? [], context)) {
      expect(findings.length, one.name).toBeLessThanOrEqual(5);
      for (const { text, cells } of findings) {
        const where = `${one.name}: ${text}`;
        expect(cells.length, where).toBeGreaterThan(0);
        let rest = text;
        const periods: string[] = [];
        for (const { row, column } of cells) {
          const shown = display(rows[row], column, context);
          periods.push(...periodsOf(rows[row], column, context.latest));
          if (rows[row]?.[column] === null) {
            expect(text, where).toMatch(/^No /);
            continue;
          }
          // In the order of the cells, and each only once.
          const at = rest.indexOf(shown);
          expect(at, `${where} (${shown})`).toBeGreaterThanOrEqual(0);
          rest = rest.slice(0, at) + rest.slice(at + shown.length);
          expect(shown, where).toMatch(/[1-9]|0\.0%/);
          count += 1;
        }
        // The periods of these cells and no others, in the same order.
        if (one.view === 'partner_product_detail') rest = rest.replace(/ since \w+ \d+/, '');
        expect(rest.match(PERIOD), where).toEqual([...new Set(periods)]);
        expect(rest.replace(PERIOD, ''), where).not.toMatch(/\d|null|undefined|NaN|–/);

        const [cell] = cells;
        const row = rows[cell?.row ?? -1];
        if (row?.kind !== 'total' && row?.name !== undefined) expect(text).toContain(row.name);
        if (row?.kind === 'total' && one.view !== 'extra_intra_totals') {
          expect(text, where).toMatch(/^Total /);
        }
        expect(text, where).not.toMatch(
          context.flow === 'import' ? /export|\bto\b|origin/i : /import|\bfrom\b|supplier/i,
        );
        checkExtreme(text, rows, cell, context);
      }
    }
  });
  console.log(`${String(count)} numbers checked`);
  expect(count).toBeGreaterThan(200);
});

/** A "largest", "highest" or "lowest" value is so, and no other looks the same. */
function checkExtreme(
  text: string,
  rows: Row[],
  cell: Finding['cells'][0] | undefined,
  c: Context,
) {
  const word = /largest|highest|lowest/.exec(text)?.[0];
  if (!word || !cell) return;
  const values = rows
    .filter((row) => !['rest', 'total'].includes(String(row.kind)))
    .map((row) => row[cell.column])
    .filter((value) => typeof value === 'number');
  const value = rows[cell.row]?.[cell.column];
  expect(value, text).toBe(word === 'lowest' ? Math.min(...values) : Math.max(...values));
  const shown = display(rows[cell.row], cell.column, c);
  const same = rows.filter(
    (row) =>
      !['rest', 'total'].includes(String(row.kind)) && display(row, cell.column, c) === shown,
  );
  expect(same, text).toHaveLength(1);
}
