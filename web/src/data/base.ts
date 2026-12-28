/** The shared base: its manifest, and its files. Files never change, so a file is downloaded only once. */
import { setOffline } from './connection';

export const BASE_URL =
  import.meta.env.VITE_BASE_URL ?? 'https://jonbeshahmadzai.github.io/EA_APP/base/v1';
const CACHE = 'base-v1';

export interface BaseFile {
  path: string;
  rows: number;
  bytes: number;
}
export interface FactFile extends BaseFile {
  hs2: string;
  year: number;
}
/** docs/DATA_CONTRACT.md, section 11. */
export interface Refresh {
  at: string;
  /** The months that were downloaded. */
  first: string;
  last: string;
  data_as_of: string;
  /** The months in which Eurostat had changed something, and how many rows. */
  revised: { month: string; added: number; removed: number; changed: number }[];
}
export interface Manifest {
  schema_version: number;
  data_from: string;
  data_as_of: string;
  built_at: string;
  eurostat_extracted_at: string;
  golden_check: string;
  facts: FactFile[];
  dimensions: Record<'products' | 'geo' | 'divisions', BaseFile>;
  /** The newest is last. */
  history: Refresh[];
}

/** A message for the person, not a mistake in the app. */
export class Problem extends Error {
  readonly title: string;
  constructor(title: string, message: string) {
    super(message);
    this.title = title;
  }
}

async function get(path: string, options?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/${path}`, options);
  } catch {
    setOffline(true);
    throw new Problem(
      'These figures are not in this browser yet',
      'They could not be loaded, because there is no connection. Reports that you opened before still work.',
    );
  }
  if (!response.ok) {
    throw new Problem(
      'The figures could not be loaded',
      `The data server answered with error ${String(response.status)}. Try again in a few minutes. Your settings are kept.`,
    );
  }
  setOffline(false);
  return response;
}

export async function loadManifest(milliseconds: number): Promise<Manifest> {
  const response = await get('manifest.json', {
    cache: 'no-cache',
    signal: AbortSignal.timeout(milliseconds),
  });
  const manifest = (await response.json()) as Manifest;
  if (manifest.schema_version !== 1) {
    throw new Problem('The app is out of date', 'Reload the page to get the newest version.');
  }
  return manifest;
}

/** Not in every browser, and not in tests. */
const openCache = async () => {
  try {
    return await caches.open(CACHE);
  } catch {
    return undefined;
  }
};

/** A file of the base, from this browser if it is there. */
export async function loadFile({ path, bytes }: BaseFile): Promise<Uint8Array> {
  const url = `${BASE_URL}/${path}`;
  const cache = await openCache();
  const kept = await cache?.match(url);
  if (kept) return new Uint8Array(await kept.arrayBuffer());
  const response = await get(path);
  const copy = response.clone();
  let content: Uint8Array;
  try {
    content = new Uint8Array(await response.arrayBuffer());
  } catch {
    throw new Problem('The figures could not be loaded', 'The connection was lost. Try again.');
  }
  if (content.length !== bytes) {
    throw new Problem(
      'The figures could not be loaded',
      'A file arrived incomplete. Try again in a few minutes.',
    );
  }
  // A full disk must not stop the report.
  await cache?.put(url, copy).catch(() => undefined);
  return content;
}

/** Removes files that the newest version of the base no longer uses. */
export async function tidyCache({ facts, dimensions }: Manifest) {
  const cache = await openCache();
  if (!cache) return;
  const used = new Set(
    [...facts, ...Object.values(dimensions)].map(({ path }) => `${BASE_URL}/${path}`),
  );
  for (const request of await cache.keys()) {
    if (!used.has(request.url)) await cache.delete(request);
  }
}
