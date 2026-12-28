import * as duckdb from '@duckdb/duckdb-wasm';
import { startDuckDB } from '../database/duckdb';

const WORKSPACE = 'opfs://workspace.duckdb';

export type Row = Record<string, unknown>;

export interface Database {
  version: string;
  query: (sql: string) => Promise<Row[]>;
}

/** Opens the workspace saved in OPFS. */
export async function openWorkspace(): Promise<Database> {
  const db = await startDuckDB();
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
