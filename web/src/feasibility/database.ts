import * as duckdb from '@duckdb/duckdb-wasm';
import ehWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';
import mvpWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import ehWasm from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import mvpWasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';

const WORKSPACE = 'opfs://workspace.duckdb';

export type Row = Record<string, unknown>;

export interface Database {
  version: string;
  query: (sql: string) => Promise<Row[]>;
}

/** Starts DuckDB-Wasm from our own origin (no CDN) and opens the workspace saved in OPFS. */
export async function openWorkspace(): Promise<Database> {
  const bundle = await duckdb.selectBundle({
    mvp: { mainModule: mvpWasm, mainWorker: mvpWorker },
    eh: { mainModule: ehWasm, mainWorker: ehWorker },
  });
  if (!bundle.mainWorker) throw new Error('No DuckDB worker available for this browser');

  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(bundle.mainWorker));
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  await db.open({
    path: WORKSPACE,
    accessMode: duckdb.DuckDBAccessMode.READ_WRITE,
    // Read only the byte ranges a query needs. DuckDB-Wasm 1.32 downloads whole files unless told
    // otherwise. GitHub Pages ignores ranges on HEAD requests, so DuckDB must probe with a GET; it
    // only does that when full reads are allowed as a fallback.
    filesystem: {
      reliableHeadRequests: false,
      allowFullHTTPReads: true,
      forceFullHTTPReads: false,
    },
    query: { castBigIntToDouble: true },
  });

  const connection = await db.connect();
  const query = async (sql: string): Promise<Row[]> => {
    const table = await connection.query(sql);
    return table.toArray().map((row: { toJSON: () => Row }) => row.toJSON());
  };
  return { version: await db.getVersion(), query };
}
