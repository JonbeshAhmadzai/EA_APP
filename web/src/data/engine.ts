/**
 * The database in the browser. It holds the workspace, and answers every report from the files of the shared
 * base. Tasks run one after the other, because they share the view `facts`.
 */
import {
  DuckDBAccessMode,
  type AsyncDuckDB,
  type AsyncDuckDBConnection,
} from '@duckdb/duckdb-wasm';
import { runView, type Row, type Value, type ViewName } from '../analysis/queries';
import { ownExtensionsSql, startDuckDB } from '../database/duckdb';
import { loadFile, type FactFile, type Manifest } from './base';
import type { Catalog, Country, Product } from './catalog';

const WORKSPACE = 'workspace.duckdb';

/**
 * - saved: the workspace is kept in this browser
 * - busy: another tab uses it
 * - unsupported: this browser can't keep it
 * - broken: it can't be opened
 */
export type Mode = 'saved' | 'busy' | 'unsupported' | 'broken';

export interface Engine {
  db: AsyncDuckDB;
  connection: AsyncDuckDBConnection;
  mode: Mode;
  /** The name of the workspace inside the database. */
  name: string;
}

/** Only one tab can use the workspace. The tab keeps it until it closes. */
async function claim(): Promise<Mode> {
  // Other browsers than Chrome and Edge are not tested, and don't have this property.
  if (!('userAgentData' in navigator)) return 'unsupported';
  return new Promise((resolve) => {
    navigator.locks
      // After a reload, the old page needs a moment to let go.
      .request('workspace', { signal: AbortSignal.timeout(2_500) }, () => {
        resolve('saved');
        return new Promise(() => undefined);
      })
      .catch(() => {
        resolve('busy');
      });
  });
}

const REMOVE = 'remove-workspace';
/** Removes a workspace that can't be opened when the app starts again: now, the database still holds the file. */
export function removeWorkspace() {
  localStorage.setItem(REMOVE, 'yes');
  window.location.reload();
}
async function removeIfAsked() {
  if (!localStorage.getItem(REMOVE)) return;
  const root = await navigator.storage.getDirectory();
  for (const name of [WORKSPACE, `${WORKSPACE}.wal`]) {
    await root.removeEntry(name).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
    });
  }
  localStorage.removeItem(REMOVE);
}

async function start(): Promise<Engine> {
  const [db, claimed] = await Promise.all([startDuckDB(), claim()]);
  let mode = claimed;
  const query = { castBigIntToDouble: true };
  if (mode === 'saved') {
    try {
      await removeIfAsked();
      await db.open({
        path: `opfs://${WORKSPACE}`,
        accessMode: DuckDBAccessMode.READ_WRITE,
        query,
      });
    } catch (error) {
      console.warn('The workspace could not be opened', error);
      mode = 'broken';
    }
  }
  // Direct input and output, as for a saved workspace: otherwise a backup file can't be read back.
  if (mode !== 'saved') await db.open({ path: ':memory:', query, useDirectIO: true });
  const connection = await db.connect();
  await connection.query(ownExtensionsSql());
  const [current] = await select(connection, 'SELECT current_database() AS name');
  return { db, connection, mode, name: String(current?.name) };
}

let engine: Promise<Engine> | undefined;
let last: Promise<unknown> = Promise.resolve();

/** Runs a task when all earlier ones are done. */
export function task<T>(work: (engine: Engine) => Promise<T>): Promise<T> {
  const result = last.then(async () => {
    engine ??= start();
    // A next attempt starts again.
    engine.catch(() => (engine = undefined));
    return work(await engine);
  });
  last = result.catch(() => undefined);
  return result;
}

export async function select(
  connection: AsyncDuckDBConnection,
  sql: string,
  values: Value[] = [],
): Promise<Row[]> {
  const statement = await connection.prepare(sql);
  try {
    const table = await statement.query(...values);
    return table.toArray().map((row: { toJSON: () => Row }) => ({ ...row.toJSON() }));
  } finally {
    await statement.close();
  }
}

const registered = new Map<string, Promise<void>>();

/** Gives the files to the database. Downloads run at the same time, and while other tasks run. */
export async function register(files: { path: string; bytes: number; rows: number }[]) {
  await Promise.all(
    files.map((file) => {
      const known = registered.get(file.path);
      if (known) return known;
      const loading = loadFile(file).then((content) =>
        task(({ db }) => db.registerFileBuffer(file.path, content)),
      );
      registered.set(file.path, loading);
      loading.catch(() => registered.delete(file.path));
      return loading;
    }),
  );
}

/** `lists` of the catalog, from the files of the base. */
export async function readLists({ dimensions }: Manifest): Promise<Omit<Catalog, 'manifest'>> {
  await register([dimensions.products, dimensions.geo]);
  return task(async ({ connection }) => ({
    products: (await select(
      connection,
      `SELECT code, level, parent, description, division, is_residual,
         first_month IS NOT NULL AS has_trade, strftime(first_month, '%Y-%m') AS first_month
       FROM read_parquet('${dimensions.products.path}') ORDER BY code`,
    )) as unknown as Product[],
    countries: (await select(
      connection,
      // Without Eurostat's notes on history, such as "(incl. Liechtenstein 'LI' -> 1994)".
      `SELECT code, regexp_replace(name, '\\s*\\(.*', '') AS name, trade_area, is_reporter,
         first_month IS NOT NULL AS has_trade
       FROM read_parquet('${dimensions.geo.path}') WHERE kind = 'country' ORDER BY name, code`,
    )) as unknown as Country[],
  }));
}

export interface Need {
  /** The code beginnings that a query asks for. */
  codes: string[];
  /** The first and last month, such as "2022-01". */
  first: string;
  last: string;
  /** Which figures: the base with extracted months around it, or one pull. */
  pull?: number | undefined;
}

/** The files of the base that have figures for a query. */
export function filesFor(facts: FactFile[], { codes, first, last, pull }: Need): FactFile[] {
  if (pull !== undefined) return [];
  const chapters = new Set(codes.map((code) => code.slice(0, 2)));
  return facts.filter(
    ({ hs2, year }) =>
      chapters.has(hs2) && year >= Number(first.slice(0, 4)) && year <= Number(last.slice(0, 4)),
  );
}

const COLUMNS =
  'period, reporter, partner, product_cn8, flow, value_eur, qty_tonnes, flags, year(period)::INTEGER AS year';

const viewOf = (parts: string[]) => `CREATE OR REPLACE TEMP VIEW facts AS
  SELECT traded.*, left(product_cn8, 4) AS hs4, products.division
  FROM (${parts.join('\n    UNION ALL ')}) AS traded
  JOIN products ON products.code = traded.product_cn8`;

const fromFiles = (files: string[]) =>
  `SELECT ${COLUMNS} FROM read_parquet([${files.map((path) => `'${path}'`).join()}], hive_partitioning = false)`;

/** Only the shared base, for use outside the app. */
export const baseSql = (files: string[]) => viewOf([fromFiles(files)]);

/**
 * The facts behind a query. The shared base decides every month that it has. Months before and after it come
 * from the person's own pulls, where the newest pull that covers a figure decides.
 */
function factsSql(files: string[], { data_from, data_as_of }: Manifest, pull?: number) {
  const pulled = `SELECT ${COLUMNS} FROM pulled_facts WHERE `;
  if (pull !== undefined) return viewOf([`${pulled} pull_id = ${String(pull)}`]);
  return viewOf([
    ...(files.length ? [fromFiles(files)] : []),
    `${pulled} period NOT BETWEEN '${data_from}-01' AND '${data_as_of}-01' AND NOT EXISTS (
       FROM pulls AS newer
       WHERE newer.id > pulled_facts.pull_id AND newer.reporter = pulled_facts.reporter
         AND newer.flow = pulled_facts.flow
         AND pulled_facts.period BETWEEN newer.first_month AND newer.last_month
         -- Newer months may not have been published yet at that time.
         AND (pulled_facts.period < '${data_from}-01' OR pulled_facts.period <= (
           SELECT max(own.period) FROM pulled_facts AS own WHERE own.pull_id = newer.id))
         AND list_contains(newer.products, pulled_facts.product_cn8)
         AND (len(newer.partners) = 0 OR list_contains(newer.partners, pulled_facts.partner)))`,
  ]);
}

let view = '';
/** After the workspace is replaced, the views must be made again. */
export const forgetViews = () => {
  view = '';
};

/** Runs one of the queries in sql/views on the figures that it needs. */
export async function answer(
  manifest: Manifest,
  name: ViewName,
  parameters: Record<string, Value>,
  need: Need,
  count = false,
): Promise<Row[]> {
  const files = filesFor(manifest.facts, need);
  await register([...Object.values(manifest.dimensions), ...files]);
  return task(async ({ connection }) => {
    if (!view) {
      for (const [table, { path }] of Object.entries(manifest.dimensions)) {
        await connection.query(
          `CREATE OR REPLACE TEMP VIEW ${table} AS FROM read_parquet('${path}')`,
        );
      }
    }
    const sql = factsSql(
      files.map(({ path }) => path),
      manifest,
      need.pull,
    );
    if (sql !== view) await connection.query(sql);
    view = sql;
    return runView(connection, name, parameters, count);
  });
}
