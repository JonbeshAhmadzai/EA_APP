import { expect, it } from 'vitest';
import type { ExplorerRow } from '../reports/load';
import { csvOf } from './excel';
import { copyText } from './copy';
import { fileName, slug } from './files';
import { explorerStep } from '../reports/load';
import { START } from '../reports/query';

it('names files without characters that are a problem', () => {
  expect(slug('Rolled: plates, sheets, strip')).toBe('Rolled-plates-sheets-strip');
  expect(slug('Türkiye')).toBe('Turkiye');
  expect(slug('Côte d’Ivoire')).toBe('Cote-d-Ivoire');
  expect(fileName(['Summary', 'Extrusions', 'EU27', 'Imports'], 'xlsx')).toBe(
    'Summary_Extrusions_EU27_Imports_2026-09.xlsx',
  );
});

it('writes CSV that Excel reads', async () => {
  const row: ExplorerRow = {
    period: '2026-09',
    reporter: 'EU27_2020',
    partner: 'BQ',
    partner_name: 'Bonaire, "Saba"',
    product: '76061292',
    hs4: '7606',
    division: 'rolled_plate',
    flow: '1',
    value_eur: 0,
    qty_tonnes: null,
    flags: 'hidden_product,hidden_partner',
  };
  const bytes = new Uint8Array(await csvOf([row]).arrayBuffer());
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(new TextDecoder().decode(bytes).split('\r\n')).toEqual([
    'period,reporter,partner,partner_name,product_cn8,hs4,division,flow,value_eur,qty_tonnes,flags',
    '2026-09,EU27_2020,BQ,"Bonaire, ""Saba""",76061292,7606,rolled_plate,import,0,,"hidden_product,hidden_partner"',
    '',
  ]);
});

it('refuses to copy a query without any file of the shared base', () => {
  const step = explorerStep({ ...START, from: '2015-01', to: '2016-12' });
  expect(() => copyText('A test', [step], true)).toThrow('only in your browser');
});

it('copies a query with its values in place', () => {
  const text = copyText('A test', [explorerStep(START)], false);
  expect(text).toContain("string_split('76061193,76061292', ',')");
  expect(text).not.toMatch(/\$\w/);
  expect(text).toContain("https://jonbeshahmadzai.github.io/EA_APP/base/v1/76-2024.parquet'");
  expect(text).not.toContain('pulled_facts');
});
