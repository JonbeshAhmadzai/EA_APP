/**
 * The person's own data, in the database of this browser: presets, notes, pulls, and what was exported and
 * opened. Every change is written to disk with a CHECKPOINT: without it, it can be lost when the browser closes.
 */
import type { AsyncDuckDBConnection } from '@duckdb/duckdb-wasm';
import { create } from 'zustand';
import type { Row, Value } from '../analysis/queries';
import { readQuery, readSearch, toSearch, type Query, type QuerySearch } from '../reports/query';
import { readChoice, type Choice } from '../reports/reports';
import { Problem } from './base';
import { forgetViews, select, task, type Mode } from './engine';
import { isWhole } from './isWhole';

/** Each step changes the tables of the version before it. Never change a step that people already have. */
export const MIGRATIONS: string[][] = [
  [
    'CREATE TABLE settings (key VARCHAR NOT NULL, value VARCHAR NOT NULL)',
    `CREATE TABLE presets (id BIGINT NOT NULL, name VARCHAR NOT NULL, report VARCHAR,
       settings VARCHAR NOT NULL, text VARCHAR NOT NULL)`,
    'CREATE TABLE notes (id VARCHAR NOT NULL, text VARCHAR NOT NULL, updated_at VARCHAR NOT NULL)',
    'CREATE TABLE export_log (id BIGINT NOT NULL, name VARCHAR NOT NULL, exported_at VARCHAR NOT NULL)',
    // No partners means all of them. Products are 8-character codes.
    `CREATE TABLE pulls (id BIGINT NOT NULL, name VARCHAR NOT NULL, query VARCHAR NOT NULL,
       reporter VARCHAR NOT NULL, flow VARCHAR NOT NULL, products VARCHAR[] NOT NULL,
       partners VARCHAR[] NOT NULL, first_month DATE NOT NULL, last_month DATE NOT NULL,
       extracted_at VARCHAR NOT NULL)`,
    `CREATE TABLE pulled_facts (pull_id BIGINT NOT NULL, period DATE NOT NULL,
       reporter VARCHAR NOT NULL, partner VARCHAR NOT NULL, product_cn8 VARCHAR NOT NULL,
       flow VARCHAR NOT NULL, value_eur BIGINT, qty_tonnes DOUBLE, flags VARCHAR)`,
  ],
];
export const VERSION = MIGRATIONS.length;
const TABLES = ['presets', 'notes', 'export_log', 'pulls', 'pulled_facts', 'settings'];

export interface Opened {
  /** The id of a report, or undefined for a query of Data explorer. */
  report?: string;
  choice?: Partial<Choice>;
  query?: QuerySearch;
  text: string;
}
export interface Preset extends Opened {
  id: number;
  name: string;
}
export interface Pull {
  id: number;
  name: string;
  query: Query;
  reporter: string;
  flow: string;
  products: string[];
  partners: string[];
  /** Such as "2015-01". */
  first: string;
  last: string;
  /** The last month that has any figures. Empty without figures. */
  newest: string;
  extracted: string;
  rows: number;
}
export interface Exported {
  id: number;
  name: string;
  date: string;
}

export interface Sentence {
  own: string;
  /** The app's sentence that it replaces. When the figures change, it is another one. */
  about: string;
}

interface State {
  /** Undefined until the workspace is open. */
  mode?: Mode;
  presets: Preset[];
  pulls: Pull[];
  exports: Exported[];
  recent: Opened[];
  note: string;
  /** The person's own sentences, by the settings of the report and the number of the sentence. */
  sentences: Record<string, Sentence>;
  used: number;
  quota: number;
}

const EMPTY = { presets: [], pulls: [], exports: [], recent: [], note: '', sentences: {} };
export const useWorkspace = create<State>()(() => ({ ...EMPTY, used: 0, quota: 1 }));

const NOTE = 'note';
const SENTENCE = 'sentence:';

async function migrate(connection: AsyncDuckDBConnection, from: number, to = VERSION) {
  for (const step of MIGRATIONS.slice(from, to))
    for (const sql of step) await connection.query(sql);
  await connection.query("DELETE FROM settings WHERE key = 'schema_version'");
  await connection.query(`INSERT INTO settings VALUES ('schema_version', '${String(to)}')`);
}

/** All or nothing. */
async function transaction<T>(
  connection: AsyncDuckDBConnection,
  work: () => Promise<T>,
): Promise<T> {
  await connection.query('BEGIN');
  try {
    const result = await work();
    await connection.query('COMMIT');
    return result;
  } catch (error) {
    // The first error matters, also when it already ended the transaction.
    await connection.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

async function versionOf(connection: AsyncDuckDBConnection, database: string): Promise<number> {
  const tables = await select(
    connection,
    "SELECT 1 FROM duckdb_tables() WHERE database_name = $1 AND table_name = 'settings'",
    [database],
  );
  if (!tables.length) return 0;
  const [row] = await select(
    connection,
    `SELECT value FROM "${database}".main.settings WHERE key = 'schema_version'`,
  );
  return Number(row?.value ?? 0);
}

/** Opens the workspace, and brings its tables up to date. Call once. */
export async function openWorkspace() {
  await task(async ({ connection, mode, name }) => {
    const version = await versionOf(connection, name);
    if (version > VERSION) {
      throw new Problem('The app is out of date', 'Reload the page to get the newest version.');
    }
    if (version < VERSION) {
      await transaction(connection, async () => {
        // From the first test of the app.
        await connection.query('DROP TABLE IF EXISTS visits');
        await migrate(connection, version);
      });
      await connection.query('CHECKPOINT');
    }
    await refresh(connection);
    useWorkspace.setState({ mode });
  });
  await measure();
}

const parsed = (json: Value | undefined): Record<string, unknown> => {
  try {
    const value: unknown = JSON.parse(String(json));
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
const listOf = (value: Value | undefined) => (value ? String(value).split(',') : []);

function readOpened(report: unknown, settings: unknown, text: unknown): Opened {
  const values = (settings ?? {}) as Record<string, unknown>;
  return typeof report === 'string'
    ? { report, choice: readChoice(values), text: String(text) }
    : { query: readSearch(values), text: String(text) };
}

async function refresh(connection: AsyncDuckDBConnection) {
  const presets = await select(connection, 'FROM presets ORDER BY id');
  const notes = await select(connection, 'FROM notes');
  const exports = await select(connection, 'FROM export_log ORDER BY id DESC LIMIT 100');
  const settings = await select(connection, "FROM settings WHERE key = 'recent'");
  const pulls = await select(
    connection,
    `SELECT id, name, query, reporter, flow, array_to_string(products, ',') AS products,
       array_to_string(partners, ',') AS partners, strftime(first_month, '%Y-%m') AS first,
       strftime(last_month, '%Y-%m') AS last, extracted_at,
       (SELECT count(*) FROM pulled_facts WHERE pull_id = pulls.id) AS rows,
       (SELECT strftime(max(period), '%Y-%m') FROM pulled_facts WHERE pull_id = pulls.id) AS newest
     FROM pulls ORDER BY id DESC`,
  );
  const { recent } = parsed(settings[0]?.value);
  const textOf = ({ text }: Row) => String(text);
  useWorkspace.setState({
    presets: presets.map(({ id, name, report, settings, text }) => ({
      ...readOpened(report, parsed(settings), text),
      id: Number(id),
      name: String(name),
    })),
    pulls: pulls.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      query: readQuery(parsed(row.query)),
      reporter: String(row.reporter),
      flow: String(row.flow),
      products: listOf(row.products),
      partners: listOf(row.partners),
      first: String(row.first),
      last: String(row.last),
      newest: String(row.newest ?? ''),
      extracted: String(row.extracted_at),
      rows: Number(row.rows),
    })),
    exports: exports.map(({ id, name, exported_at }) => ({
      id: Number(id),
      name: String(name),
      date: String(exported_at),
    })),
    recent: Array.isArray(recent)
      ? (recent as Record<string, unknown>[]).map(({ report, settings, text }) =>
          readOpened(report, settings, text),
        )
      : [],
    note: notes.filter(({ id }) => id === NOTE).map(textOf)[0] ?? '',
    sentences: Object.fromEntries(
      notes
        .filter(({ id }) => String(id).startsWith(SENTENCE))
        .map((row) => {
          const { own, about } = parsed(row.text);
          return [
            String(row.id).slice(SENTENCE.length),
            { own: String(own), about: String(about) },
          ];
        }),
    ),
  });
}

async function measure() {
  const { usage = 0, quota = 1 } = await navigator.storage.estimate();
  useWorkspace.setState({ used: usage, quota });
}

/** Changes the workspace, all or nothing, and shows the result. */
async function change(work: (connection: AsyncDuckDBConnection) => Promise<unknown>) {
  await task(async ({ connection }) => {
    await transaction(connection, () => work(connection));
    await connection.query('CHECKPOINT');
    await refresh(connection);
  });
  // The browser then doesn't clear the workspace to make room. It may say no.
  await navigator.storage.persist();
  await measure();
}

// Also the order in which things were made.
let newest = 0;
const nextId = () => (newest = Math.max(Date.now(), newest + 1));
const now = () => new Date().toISOString();

type NewPreset = Omit<Preset, 'id'>;
export const savePreset = ({ name, report, choice, query, text }: NewPreset) =>
  change((connection) =>
    select(connection, 'INSERT INTO presets VALUES ($1, $2, $3, $4, $5)', [
      nextId(),
      name,
      report ?? null,
      JSON.stringify(choice ?? query ?? {}),
      text,
    ]),
  );
export const renamePreset = (id: number, name: string) =>
  change((connection) =>
    select(connection, 'UPDATE presets SET name = $1 WHERE id = $2', [name, id]),
  );
export const deletePreset = (id: number) =>
  change((connection) => select(connection, 'DELETE FROM presets WHERE id = $1', [id]));

const saveNoteAs = (id: string, text: string | undefined) =>
  change(async (connection) => {
    await select(connection, 'DELETE FROM notes WHERE id = $1', [id]);
    if (text) await select(connection, 'INSERT INTO notes VALUES ($1, $2, $3)', [id, text, now()]);
  });
export const saveNote = (text: string) => saveNoteAs(NOTE, text);
/** Without a sentence, the app's own comes back. */
export const saveSentence = (key: string, sentence: Sentence | undefined) =>
  saveNoteAs(SENTENCE + key, sentence && JSON.stringify(sentence));

export const logExport = (name: string) =>
  change((connection) =>
    select(connection, 'INSERT INTO export_log VALUES ($1, $2, $3)', [nextId(), name, now()]),
  );

/** Remembers the last five reports and queries. */
export const visit = (opened: Opened) =>
  change(async (connection) => {
    // The list as it is when this change has its turn.
    const recent = [
      opened,
      ...useWorkspace.getState().recent.filter(({ text }) => text !== opened.text),
    ].slice(0, 5);
    const value = JSON.stringify({
      recent: recent.map(({ report, choice, query, text }) => ({
        report,
        settings: choice ?? query,
        text,
      })),
    });
    await connection.query("DELETE FROM settings WHERE key = 'recent'");
    await select(connection, "INSERT INTO settings VALUES ('recent', $1)", [value]);
  });

export type NewPull = Omit<Pull, 'id' | 'rows' | 'extracted' | 'newest'>;
/** `insert` adds the rows to pulled_facts, under the number that it is given. */
export async function savePull(
  pull: NewPull,
  insert: (connection: AsyncDuckDBConnection, id: number) => Promise<void>,
): Promise<number> {
  const id = nextId();
  await change(async (connection) => {
    await select(
      connection,
      `INSERT INTO pulls VALUES ($1, $2, $3, $4, $5, string_split($6, ','),
         CASE $7 WHEN '' THEN [] ELSE string_split($7, ',') END, $8::DATE, $9::DATE, $10)`,
      [
        id,
        pull.name,
        JSON.stringify(toSearch(pull.query)),
        pull.reporter,
        pull.flow,
        pull.products.join(),
        pull.partners.join(),
        `${pull.first}-01`,
        `${pull.last}-01`,
        now(),
      ],
    );
    await insert(connection, id);
  });
  return id;
}
export const deletePull = (id: number) =>
  change(async (connection) => {
    await select(connection, 'DELETE FROM pulled_facts WHERE pull_id = $1', [id]);
    await select(connection, 'DELETE FROM pulls WHERE id = $1', [id]);
  });

/** One database file with everything in the workspace. */
export async function backUp(): Promise<{ name: string; content: Uint8Array<ArrayBuffer> }> {
  const content = await task(async ({ db, connection, name }) => {
    // A new name each time, so that a backup that failed doesn't stop the next one.
    const file = `backup-${String(nextId())}.duckdb`;
    await connection.query(`ATTACH '${file}' AS backup`);
    try {
      await connection.query('USE backup');
      await migrate(connection, 0);
      await connection.query('DELETE FROM settings');
      for (const table of TABLES)
        await connection.query(`INSERT INTO backup.${table} FROM "${name}".main.${table}`);
    } finally {
      await connection.query(`USE "${name}"`);
      await connection.query('DETACH backup');
    }
    return new Uint8Array(await db.copyFileToBuffer(file));
  });
  return { name: `workspace-${now().slice(0, 10).replaceAll('-', '')}.duckdb`, content };
}

const WRONG = 'This is not a backup of this app';

/** Replaces the workspace by a backup. If anything is wrong with the file, the workspace stays as it is. */
export async function restore(content: Uint8Array) {
  if (!isWhole(content)) {
    throw new Problem(
      WRONG,
      'The file is damaged, or it is another kind of file. Nothing was changed.',
    );
  }
  await task(async ({ db, connection }) => {
    // A new name each time: the database remembers files.
    const file = `restore-${String(nextId())}.duckdb`;
    await db.registerFileBuffer(file, content);
    try {
      try {
        await connection.query(`ATTACH '${file}' AS backup (READ_ONLY)`);
      } catch {
        throw new Problem(
          WRONG,
          'The file is damaged, or it is another kind of file. Nothing was changed.',
        );
      }
      const version = await versionOf(connection, 'backup');
      if (version > VERSION) {
        throw new Problem(
          'This backup is from a newer version of the app',
          'Reload the page to update the app, then try again. Nothing was changed.',
        );
      }
      if (!Number.isInteger(version) || version < 1) {
        throw new Problem(WRONG, 'It has no workspace inside. Nothing was changed.');
      }
      try {
        await transaction(connection, async () => {
          for (const table of TABLES) await connection.query(`DROP TABLE IF EXISTS ${table}`);
          await migrate(connection, 0, version);
          await connection.query('DELETE FROM settings');
          for (const table of TABLES)
            await connection.query(`INSERT INTO ${table} BY NAME FROM backup.main.${table}`);
          await migrate(connection, version);
        });
      } catch (error) {
        console.warn('The backup could not be restored', error);
        throw new Problem(WRONG, 'Some of its contents are missing or wrong. Nothing was changed.');
      }
      forgetViews();
      await connection.query('CHECKPOINT');
      await refresh(connection);
    } finally {
      await connection.query('DETACH DATABASE IF EXISTS backup');
      await db.dropFile(file);
    }
  });
  await measure();
}
