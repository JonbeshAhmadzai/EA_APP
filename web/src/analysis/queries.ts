import type { AsyncDuckDBConnection } from '@duckdb/duckdb-wasm';

export type Value = string | number | boolean | null;
export type Row = Record<string, Value>;

export type ViewName =
  | 'cn8_breakdown'
  | 'country_focus'
  | 'extra_intra_totals'
  | 'monthly_trend'
  | 'partner_product_detail'
  | 'partner_summary'
  | 'supplier_destinations'
  | 'trade_rows'
  | 'trade_totals';

/** The same files that the Python pipeline runs. */
const files = import.meta.glob<string>('../../../sql/views/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/**
 * Turns `$name` into `$1`, `$2`, …, because DuckDB-Wasm only takes parameters by position. Comments are
 * removed first, as they mention parameters too.
 */
export function bind(sql: string, parameters: Record<string, Value>) {
  const names: string[] = [];
  const text = sql.replace(/--.*$/gm, '').replace(/\$([a-z]\w*)/g, (_, name: string) => {
    if (!names.includes(name)) names.push(name);
    return `$${String(names.indexOf(name) + 1)}`;
  });
  const missing = names.filter((name) => parameters[name] === undefined);
  const unknown = Object.keys(parameters).filter((name) => !names.includes(name));
  if (missing.length || unknown.length) {
    throw new Error(`Parameters missing: [${missing.join()}], unknown: [${unknown.join()}]`);
  }
  return { text, values: names.map((name) => parameters[name] ?? null) };
}

export function sqlOf(name: ViewName): string {
  const sql = files[`../../../sql/views/${name}.sql`];
  if (sql === undefined) throw new Error(`There is no query ${name}`);
  return sql;
}

/**
 * Runs one report query on the tables `facts`, `geo`, `products` and `divisions`. With `count`, the answer is
 * one row with the number of rows, `n`.
 */
export async function runView(
  connection: AsyncDuckDBConnection,
  name: ViewName,
  parameters: Record<string, Value>,
  count = false,
): Promise<Row[]> {
  const bound = bind(sqlOf(name), parameters);
  const { values } = bound;
  const text = count ? `SELECT count(*)::DOUBLE AS n FROM (${bound.text})` : bound.text;
  const statement = await connection.prepare(text);
  try {
    const table = await statement.query(...values);
    return table.toArray().map((row: { toJSON: () => Row }) => ({ ...row.toJSON() }));
  } finally {
    await statement.close();
  }
}
