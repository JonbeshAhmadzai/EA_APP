/**
 * What the app must know before it can show anything: the manifest of the shared base, and the lists of products
 * and countries. main.tsx loads them before the app, so that every other file can use them directly.
 */
import { loadManifest, tidyCache, type Manifest } from './base';
import { setOffline } from './connection';

export interface Product {
  code: string;
  level: string;
  parent: string | null;
  description: string;
  division: string | null;
  is_residual: boolean;
  /** Whether the shared base has any trade under this code. */
  has_trade: boolean;
  /** The first month with trade in the shared base, such as "2022-01". */
  first_month: string | null;
}
export interface Country {
  code: string;
  name: string;
  trade_area: string;
  is_reporter: boolean;
  /** Whether it is a partner in any trade of the shared base. */
  has_trade: boolean;
}
export interface Catalog {
  manifest: Manifest;
  products: Product[];
  countries: Country[];
}

const KEY = 'catalog-2';
let current: Catalog | undefined;

export function catalog(): Catalog {
  if (!current) throw new Error('The catalog is not loaded yet');
  return current;
}
export const setCatalog = (next: Catalog) => {
  current = next;
};

function stored(): Catalog | undefined {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Catalog | null) ?? undefined;
  } catch {
    return undefined;
  }
}
const listsOf = ({ dimensions }: Manifest) => dimensions.products.path + dimensions.geo.path;

/** `readLists` reads the lists with the database, which takes a second. So they are kept. */
export async function loadCatalog(
  readLists: (manifest: Manifest) => Promise<Omit<Catalog, 'manifest'>>,
) {
  const before = stored();
  let manifest: Manifest;
  try {
    // Don't wait long for a slow connection when there is something to show.
    manifest = await loadManifest(before ? 6_000 : 60_000);
  } catch (error) {
    if (!before) throw error;
    setOffline(true);
    current = before;
    return;
  }
  current =
    before && listsOf(before.manifest) === listsOf(manifest)
      ? { ...before, manifest }
      : { manifest, ...(await readLists(manifest)) };
  localStorage.setItem(KEY, JSON.stringify(current));
  void tidyCache(manifest);
}
