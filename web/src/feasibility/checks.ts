import { COMEXT_TEST_URL, RANGE_TEST_URL } from './config';
import type { Database } from './database';
import { buildSampleWorkbook } from './excel';

export async function checkWorkspace(db: Database): Promise<string> {
  await db.query('CREATE TABLE IF NOT EXISTS visits (opened_at TIMESTAMPTZ)');
  const [before] = await db.query('SELECT count(*) AS n FROM visits');
  await db.query('INSERT INTO visits VALUES (now())');
  // Without a checkpoint, committed rows can be lost when the browser closes.
  await db.query('CHECKPOINT');
  const persisted = await navigator.storage.persist();
  return `Earlier visits found: ${String(before?.n)}. Persistent storage granted: ${persisted ? 'yes' : 'no'}`;
}

export async function checkParquet(db: Database): Promise<string> {
  // DuckDB-Wasm would otherwise download its Parquet extension from extensions.duckdb.org.
  await db.query(
    `SET custom_extension_repository = '${new URL('/duckdb-extensions', location.href).href}'`,
  );
  const started = performance.now();
  const [row] = await db.query(
    `SELECT count(*) AS n, sum(id)::BIGINT AS total FROM read_parquet('${RANGE_TEST_URL}')
     WHERE id BETWEEN 1000 AND 1999`,
  );
  const ms = Math.round(performance.now() - started);
  if (row?.n !== 1000 || row.total !== 1_499_500) {
    throw new Error(`Unexpected result: ${JSON.stringify(row)}`);
  }
  return `Read 1,000 matching rows in ${String(ms)} ms`;
}

export async function checkComext(): Promise<string> {
  const response = await fetch(COMEXT_TEST_URL);
  if (!response.ok) throw new Error(`Eurostat answered HTTP ${String(response.status)}`);
  const lines = (await response.text()).trim().split(/\r?\n/);
  if (!lines[0]?.includes('OBS_VALUE') || lines.length !== 4) {
    throw new Error('Eurostat answered with an unexpected format');
  }
  return 'Direct request allowed. 3 rows received';
}

export async function checkExcel(): Promise<{ detail: string; file: Blob }> {
  const file = await buildSampleWorkbook();
  return { detail: `Workbook built (${String(Math.round(file.size / 1024))} KB)`, file };
}
