import { describe, expect, it } from 'vitest';
import { codesAt, isTooLarge, liveRequests, type LiveQuery } from '../data/eurostat';
import { analysisOf, kindsOf, obstacle, optionsFor, withPartner } from './analyses';
import { guess, quantityUnitOf, valueUnitOf } from './columns';
import { profileOf } from './profile';

describe('columns of a file', () => {
  it('knows the files of the app, and those of Eurostat', () => {
    const own = guess(
      'period,reporter,reporter_name,partner,partner_name,flow,level,product,value_eur,qty_tonnes'.split(
        ',',
      ),
    );
    expect(own.sure).toBe(true);
    expect(own.mapping.columns).toEqual({
      period: 'period',
      reporter: 'reporter',
      partner: 'partner',
      flow: 'flow',
      product: 'product',
      value: 'value_eur',
      quantity: 'qty_tonnes',
    });
    // From Data explorer: hs4 is only the start of the code.
    expect(
      guess('period,reporter,partner,product_cn8,hs4,flow,value_eur,qty_tonnes'.split(',')).mapping
        .columns.product,
    ).toBe('product_cn8');
    const eurostat = guess(
      'DATAFLOW,LAST UPDATE,freq,reporter,partner,product,flow,indicators,TIME_PERIOD,OBS_VALUE'.split(
        ',',
      ),
    );
    expect(eurostat.sure).toBe(true);
    expect(eurostat.mapping.columns).toMatchObject({
      period: 'TIME_PERIOD',
      indicator: 'indicators',
      figure: 'OBS_VALUE',
    });
  });

  it('reads units, and asks when they are not written', () => {
    const { mapping, sure } = guess([
      'Month',
      'Country',
      'HS code',
      'Flow',
      'Value (€ thousand)',
      'Quantity (kg)',
    ]);
    expect(sure).toBe(true);
    expect(mapping).toMatchObject({ valueUnit: '1000', quantityUnit: '0.001' });
    expect(guess(['Month', 'Country', 'HS code', 'Flow', 'Value']).sure).toBe(false);
    expect(guess(['Month', 'Country', 'HS code', 'Tonnes']).sure).toBe(false); // import or export?
    expect(guess(['a', 'b']).mapping.columns).toEqual({});
  });

  it.each([
    ['Value (€)', '1'],
    ['VALUE_IN_EUROS', '1'],
    ['Value (€ ’000)', '1000'],
    ['Value EUR 000', '1000'],
    ['Value (TEUR)', '1000'],
    ['Value (1,000 EUR)', '1000'],
    ['Value (EUR mn)', '1000000'],
    ['Value (EUR bn)', '1000000000'],
    ['Value', undefined],
    ['Value (USD)', undefined],
    ['Value EUR 2024', undefined],
  ])('value in %s', (header, unit) => {
    expect(valueUnitOf(header)).toBe(unit);
  });
  it.each([
    ['qty_tonnes', '1'],
    ['QUANTITY_IN_100KG', '0.1'],
    ['Net weight (kg)', '0.001'],
    ['Quantity (1000 kg)', '1'],
    ['Quantity (1,000 kg)', '1'],
    ["Tonnes ('000)", '1000'],
    ['Quantity (thousand tonnes)', '1000'],
    ['Quantity (kilotonnes)', '1000'],
    ['Quantity', undefined],
    ['Short tons', undefined],
  ])('quantity in %s', (header, unit) => {
    expect(quantityUnitOf(header)).toBe(unit);
  });

  it('never takes a price or a change for a value, and asks when several columns fit', () => {
    const start = ['Month', 'Country', 'HS code', 'Flow'];
    const found = (...more: string[]) => {
      const { mapping, sure } = guess([...start, ...more]);
      return [mapping.columns.value, mapping.columns.quantity, sure];
    };
    expect(found('EUR per tonne', 'Trade value (EUR)', 'Tonnes')).toEqual([
      'Trade value (EUR)',
      'Tonnes',
      true,
    ]);
    expect(found('Value EUR change %', 'Total EUR')).toEqual(['Total EUR', undefined, true]);
    expect(found('Tonnes_YoY', 'Net tonnes')).toEqual([undefined, 'Net tonnes', true]);
    expect(found('Value (EUR) 2024', 'Value (EUR) 2025')[2]).toBe(false);
    expect(found('Tonnes', 'Net weight (kg)')[2]).toBe(false);
    // Metric or million tonnes?
    expect(found('Value EUR', 'MT')).toEqual(['Value EUR', 'MT', false]);
  });
});

const row = (
  what: string,
  code: string,
  name: string | null = null,
  note: string | null = null,
) => ({
  what,
  code,
  name,
  n: 10,
  note,
  lost: 0,
});
const months = Array.from({ length: 9 }, (_, index) => `2026-0${String(index + 1)}`);
const profile = profileOf([
  row('level', '4', null, 'added up'),
  row('level', '8'),
  row('flow', '1'),
  row('reporter', 'EU27_2020', 'EU27', 'total'),
  row('partner', 'TR', 'Türkiye', 'country'),
  row('partner', 'CN', 'China', 'country'),
  row('partner', 'EXT_EU27_2020', 'Extra-EU27', 'total'),
  row('product', '7604', 'Bars', '4'),
  row('product', '76042910', 'Bars', '8'),
  row('measure', 'value_eur'),
  row('measure', 'qty_tonnes'),
  row('span', '2024-01', '2026-09'),
  ...['2024', '2025', '2026'].map((year) => row('period', `ytd ${year}-01-01`, `Jan–Sep ${year}`)),
  ...['2024', '2025'].map((year) => row('period', `full ${year}-01-01`, year)),
  ...months.map((month) => row('period', `month ${month}-01`, month)),
]);

describe('options', () => {
  it('starts with the level of the file, and the newest years that can be compared', () => {
    expect(optionsFor(analysisOf('partners'), profile, {})).toMatchObject({
      level: '8',
      kind: 'ytd',
      first: '2024-01-01',
      last: '2026-01-01',
      reporter: 'EU27_2020',
      measure: 'qty_tonnes',
      descriptions: true,
    });
    expect(optionsFor(analysisOf('trend'), profile, {}).kind).toBe('month');
    expect(kindsOf(profile).map(({ label }) => label)).toEqual([
      'Full years',
      'Jan–Sep of each year',
      'Months',
    ]);
  });

  it('forgets what does not fit', () => {
    const options = optionsFor(analysisOf('pivot'), profile, {
      level: '4',
      products: ['76042910', '7604'],
      kind: 'full',
      last: '2025-01-01',
      first: '2026-01-01',
      flow: '2',
      partners: ['XX', 'CN'],
      rows: 'product',
      columns: 'product',
    });
    expect(options).toMatchObject({
      products: ['7604'],
      first: '2024-01-01',
      flow: '1',
      partners: ['CN'],
      columns: 'period',
    });
  });

  it('never adds a total to its own countries', () => {
    expect(withPartner(profile, ['CN'], ['CN', 'EXT_EU27_2020'])).toEqual(['EXT_EU27_2020']);
    expect(withPartner(profile, ['EXT_EU27_2020'], ['EXT_EU27_2020', 'TR'])).toEqual(['TR']);
    expect(withPartner(profile, ['CN', 'TR'], ['CN'])).toEqual(['CN']);
  });

  it('never takes a total for a member state', () => {
    const reporters = (...codes: [string, string][]) => ({
      ...profile,
      reporters: codes.map(([code, note]) => ({ code, name: code, isTotal: note === 'total' })),
    });
    const first = (one: typeof profile) => optionsFor(analysisOf('partners'), one, {}).reporter;
    expect(first(reporters(['DE', ''], ['EA20', 'total'], ['FR', '']))).toBe('members');
    expect(first(reporters(['EA20', 'total'], ['FR', '']))).toBe('FR');
    expect(first(reporters(['EA20', 'total'], ['EU15', 'total']))).toBe('EA20');
    // Comparing reporters is about the countries, also when the EU is in the file.
    const several = reporters(['EU27_2020', 'total'], ['DE', ''], ['FR', '']);
    expect(first(several)).toBe('EU27_2020');
    expect(optionsFor(analysisOf('growth'), several, { by: 'reporter' }).reporter).toBe('members');
    expect(optionsFor(analysisOf('pivot'), several, { rows: 'reporter' }).reporter).toBe('members');
  });

  it('says what a file can’t answer', () => {
    expect(obstacle('balance', profile)).toBe('The file only has imports');
    expect(obstacle('reporters', profile)).toBe('The file has only one reporter');
    expect(obstacle('growth', profile)).toBeUndefined();
  });
});

describe('questions for Eurostat', () => {
  const query: LiveQuery = {
    level: 'HS6',
    products: ['7604'],
    partners: ['CN', 'TR'],
    reporters: ['EU27_2020', 'DE'],
    flows: ['import', 'export'],
    from: '2025-01',
    to: '2025-12',
  };
  it('asks for the codes of the level', () => {
    expect(codesAt('HS2', ['76'])).toEqual(['76']);
    expect(codesAt('HS4', ['7604', '7606'])).toEqual(['7604', '7606']);
    const codes = codesAt('HS6', ['7604']);
    expect(codes.length).toBeGreaterThan(1);
    expect(codes.every((code) => code.length === 6 && code.startsWith('7604'))).toBe(true);
    expect(liveRequests(query)).toEqual([
      expect.stringContaining(`/M.EU27_2020+DE.CN+TR.${codes.join('+')}.1+2.VALUE_IN_EUROS+`),
    ]);
  });
  it('splits what is too large for one answer', () => {
    const large = {
      ...query,
      level: 'CN8' as const,
      products: ['76'],
      partners: ['extra_eu'],
      from: '2020-01',
    };
    const requests = liveRequests(large);
    expect(requests.length).toBeGreaterThan(2);
    for (const url of requests) {
      const [, reporters = '', , products = '', flows = ''] = (
        new URL(url).pathname.split('/').at(-1) ?? ''
      ).split('.');
      const { searchParams } = new URL(url);
      const count = (list: string) => list.split('+').length;
      const month = (name: string) => {
        const [year = 0, number = 0] = (searchParams.get(name) ?? '').split('-').map(Number);
        return year * 12 + number;
      };
      const cells =
        2 *
        278 *
        count(reporters) *
        count(products) *
        count(flows) *
        (month('endPeriod') - month('startPeriod') + 1);
      expect(cells).toBeLessThanOrEqual(500_000);
    }
    expect(isTooLarge({ ...large, reporters: ['DE', 'FR', 'IT', 'ES'], from: '2010-01' })).toBe(
      true,
    );
  });
});
