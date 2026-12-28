import * as duckdb from '@duckdb/duckdb-wasm';
import ehWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';
import mvpWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import ehWasm from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import mvpWasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';

const START_LIMIT = 120_000;

/** Starts DuckDB-Wasm from our own origin, without a CDN. No database is open yet. */
export async function startDuckDB(): Promise<duckdb.AsyncDuckDB> {
  const bundle = await duckdb.selectBundle({
    mvp: { mainModule: mvpWasm, mainWorker: mvpWorker },
    eh: { mainModule: ehWasm, mainWorker: ehWorker },
  });
  if (!bundle.mainWorker) throw new Error('No DuckDB worker available for this browser');

  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(bundle.mainWorker));
  // When its download breaks off, the worker says nothing.
  await Promise.race([
    db.instantiate(bundle.mainModule, bundle.pthreadWorker),
    new Promise((_, reject) => {
      setTimeout(() => {
        reject(new Error('The database did not start'));
      }, START_LIMIT);
    }),
  ]);
  return db;
}

/**
 * Serves DuckDB's Parquet extension from our own origin. DuckDB-Wasm would otherwise download it from
 * extensions.duckdb.org. Run this once per database.
 */
export const ownExtensionsSql = () =>
  `SET custom_extension_repository = '${new URL('/duckdb-extensions', location.href).href}'`;
