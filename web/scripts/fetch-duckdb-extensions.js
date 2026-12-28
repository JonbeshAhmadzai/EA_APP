// Downloads DuckDB's signed Parquet extension into public/, so the app serves it from its own
// origin instead of contacting extensions.duckdb.org from every user's browser.
// When upgrading @duckdb/duckdb-wasm, update VERSION (its DuckDB version) and the checksums.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const VERSION = 'v1.4.3';
const SHA256 = {
  wasm_eh: '22765c8f7dc741cda2b571a66ac7bb355295d7d69a6c37e5315b265672984f55',
  wasm_mvp: '0785c6c95d003eff4faa7b3b4b660f02c9c92f6d68d135ddf330d42e3a650600',
};

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

await Promise.all(
  Object.entries(SHA256).map(async ([platform, expected]) => {
    const path = `${VERSION}/${platform}/parquet.duckdb_extension.wasm`;
    const target = new URL(`../public/duckdb-extensions/${path}`, import.meta.url);
    const existing = await readFile(target).catch(() => null);
    if (existing && sha256(existing) === expected) return;

    const response = await fetch(`https://extensions.duckdb.org/${path}`);
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    if (sha256(data) !== expected) throw new Error(`${path}: checksum mismatch`);
    await mkdir(new URL('.', target), { recursive: true });
    await writeFile(target, data);
    console.log(`Fetched ${path}`);
  }),
);
