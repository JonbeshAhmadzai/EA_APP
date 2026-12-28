/**
 * The figures of the clickable prototype. They are real, made by pipeline/scripts/make_prototype_data.py with the
 * report queries, but only for one selection per report. Phase 10 replaces this with the database.
 */
import type { Measure } from '../analysis/format';
import type { Row } from '../analysis/queries';
import codesJson from './data/codes.json';
import statusJson from './data/status.json';

export interface ReportRows {
  A: Record<string, Row[]>;
  B: Row[];
  C: Row[];
  D: Row[];
  E: Row[];
  F: Record<'extra_eu' | 'intra_eu' | 'totals', Row[]>;
  G: Row[];
}

const FILES = {
  'import-qty_tonnes': () => import('./data/import-qty_tonnes.json'),
  'import-value_eur': () => import('./data/import-value_eur.json'),
  'export-qty_tonnes': () => import('./data/export-qty_tonnes.json'),
  'export-value_eur': () => import('./data/export-value_eur.json'),
};

export async function loadReports(
  flow: 'import' | 'export',
  measure: Measure,
): Promise<ReportRows> {
  const file = await FILES[`${flow}-${measure}`]();
  return file.default;
}

export interface ExplorerRow {
  period: string;
  product: string;
  partner: string;
  value_eur: number;
  qty_tonnes: number;
  flags: string | null;
}

export async function loadExplorer(): Promise<ExplorerRow[]> {
  return (await import('./data/explorer.json')).default;
}

export interface Product {
  code: string;
  level: string;
  parent: string | null;
  description: string;
  division: string | null;
}
export const products: Product[] = codesJson.products;
export const partners = codesJson.partners;
export const divisions = codesJson.divisions;
export const status = statusJson;

export const LATEST = status.data_as_of;

export const divisionName = (id: string | null) =>
  divisions.find((division) => division.id === id)?.name ?? '';
export const partnerName = (code: string) =>
  partners.find((partner) => partner.code === code)?.name ?? code;
export const codesOf = (id: string) =>
  divisions.find((division) => division.id === id)?.codes.join(' + ') ?? '';

const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
export const dateLabel = (iso: string) => dates.format(new Date(iso));
export const EXTRACTED = dateLabel(status.eurostat_extracted_at);

const megabytes = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
export const sizeLabel = (bytes: number) => `${megabytes.format(bytes / 1e6)} MB`;
export const countLabel = (count: number) => count.toLocaleString('en-GB');
