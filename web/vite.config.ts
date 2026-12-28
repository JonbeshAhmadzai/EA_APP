import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { parse } from 'yaml';
import pkg from './package.json' with { type: 'json' };

/** The pipeline and the app share the files in config/. */
const yaml: Plugin = {
  name: 'yaml',
  transform: (code, id) =>
    id.endsWith('.yaml')
      ? { code: `export default ${JSON.stringify(parse(code))}`, map: null }
      : undefined,
};

/**
 * Lists the files of the app for the service worker, so that the app also opens without a connection. Left out
 * are DuckDB for old browsers and the font files for other alphabets, which are big and rarely needed.
 */
const offline: Plugin = {
  name: 'offline',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter(
      (file) => file !== 'index.html' && !/duckdb-(browser-)?mvp|vietnamese/.test(file),
    );
    const code = readFileSync(new URL('service-worker.js', import.meta.url), 'utf8');
    this.emitFile({
      type: 'asset',
      fileName: 'sw.js',
      source: code
        .replace(
          "'%VERSION%'",
          JSON.stringify(createHash('sha256').update(files.join()).digest('hex')),
        )
        .replace("['%FILES%']", JSON.stringify(files.map((file) => `/${file}`))),
    });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), yaml, offline],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // The report queries are shared with the pipeline, one folder up.
  server: { fs: { allow: ['..'] } },
  test: {
    environment: 'jsdom',
    setupFiles: 'src/test/setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
