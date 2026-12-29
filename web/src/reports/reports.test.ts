import { describe, expect, it, test } from 'vitest';
import { catalog } from '../data/catalog';
import { countryOptions, detailedCodes, divisions, manifest } from '../data/codes';
import { filesFor } from '../data/engine';
import { requestsFor, tooLarge } from '../data/eurostat';
import type { Pull } from '../data/workspace';
import { nameParts, settingsText, usedChoice } from './blocks';
import {
  covers,
  explorerStep,
  incomplete,
  missingMonths,
  monthsOf,
  pullsFor,
  stepsOf,
} from './load';
import {
  breakdownOf,
  describe as say,
  byLevel,
  isOutside,
  isValid,
  queryOf,
  sameQuery,
  START,
  toQuery,
  toSearch,
  type Query,
} from './query';
import { defaultsOf, readChoice, reports, type Letter } from './reports';

const report = (letter: Letter) => {
  const found = reports.find((one) => one.letter === letter);
  if (!found) throw new Error(letter);
  return found;
};

describe('settings of a report', () => {
  it('ignores what does not exist', () => {
    expect(
      readChoice({
        reporter: 'XYZ',
        partner: 'nowhere',
        product: '99999999',
        heading: '76',
        flow: 'export',
        top: 7,
        from: '1950',
        other: 1,
      }),
    ).toEqual({ flow: 'export', top: '7' });
  });

  it('come from config/views.yaml', () => {
    expect(reports.map(({ id }) => id)).toEqual([
      'division_summary',
      'monthly_trend',
      'partner_product_detail',
      'cn8_breakdown',
      'supplier_destinations',
      'extra_intra',
      'country_focus',
    ]);
    expect(defaultsOf('B')).toMatchObject({ top: '5', from: '2022', measure: 'qty_tonnes' });
  });

  it('are all in the text, so that two texts are only equal for the same figures', () => {
    const changes = {
      reporter: 'DE',
      flow: 'export',
      partners: 'all',
      measure: 'value_eur',
      group: 'scrap',
      product: 'wire',
      partner: 'IN',
      heading: '7607',
      top: '9',
      from: '2020',
    } as const;
    for (const one of reports) {
      const before = defaultsOf(one.letter);
      const used = Object.keys(usedChoice(one, before));
      for (const [key, value] of Object.entries(changes)) {
        const after = settingsText(one, { ...before, [key]: value });
        if (used.includes(key))
          expect(after, `${one.id} ${key}`).not.toBe(settingsText(one, before));
        else expect(after, `${one.id} ${key}`).toBe(settingsText(one, before));
      }
    }
  });

  it('name the file as in the brief', () => {
    expect(nameParts(report('A'), { ...defaultsOf('A'), group: 'extrusions' })).toEqual([
      'Summary',
      'Extrusions',
      'EU27',
      'Imports',
    ]);
  });
});

describe('the queries of a report', () => {
  it('ask for the right codes, flow and years', () => {
    const [step] = stepsOf(report('C'), { ...defaultsOf('C'), flow: 'export', from: '2020' });
    expect(step?.parameters).toEqual({
      latest: '2026-09-01',
      flow: '2',
      measure: 'qty_tonnes',
      reporter: 'EU27_2020',
      partner: 'CN',
      codes: '76042910',
      first_year: 2020,
    });
    // The average of January 2020 begins in February 2019.
    expect(step?.need).toEqual({ codes: ['76042910'], first: '2019-02', last: '2026-09' });
  });

  it('read only the files with figures', () => {
    const files = filesFor(manifest.facts, {
      codes: ['7604', '2606'],
      first: '2024-05',
      last: '2025-02',
    });
    expect(files.map(({ hs2, year }) => `${hs2}-${String(year)}`)).toEqual([
      '26-2024',
      '26-2025',
      '76-2024',
      '76-2025',
    ]);
    expect(
      filesFor(manifest.facts, { codes: ['7604'], first: '2024-01', last: '2025-01', pull: 1 }),
    ).toEqual([]);
  });

  it('cover all divisions with the four chapters', () => {
    const [step] = stepsOf(report('G'), defaultsOf('G'));
    for (const { codes } of divisions)
      for (const code of codes) expect(step?.need.codes).toContain(code.slice(0, 2));
  });
});

describe('a query of Data explorer', () => {
  const query: Query = {
    ...START,
    products: ['7606'],
    partners: ['extra_eu'],
    rows: 'chosen',
    pull: 5,
  };

  it('survives the address, and ignores unknown codes', () => {
    expect(toQuery(toSearch(query))).toEqual(query);
    expect(toQuery({ products: '7606,abc', partners: '', reporter: 'XX', from: 'x' })).toEqual({
      ...START,
      products: ['7606'],
      partners: [],
      from: 'x',
    });
  });

  it('doesn’t turn unknown partners into all partners', () => {
    expect(toQuery({ partners: 'QQ,abc' }).partners).toEqual(START.partners);
    expect(toQuery({ partners: '' }).partners).toEqual([]);
  });

  it('knows valid months, and months outside the shared base', () => {
    expect(isValid({ ...START, from: '2024-13' })).toBe(false);
    expect(isValid({ ...START, from: '2026-10' })).toBe(false);
    expect(isValid({ ...START, products: [] })).toBe(false);
    expect(isOutside({ ...START, from: '2017-12' })).toBe(true);
    expect(isOutside({ ...START, to: '2026-10' })).toBe(true);
    expect(isOutside({ ...START, from: '2018-01' })).toBe(false);
  });

  it('is the same in another order, but not with another kind of rows', () => {
    expect(sameQuery(START, { ...START, products: START.products.toReversed() })).toBe(true);
    expect(sameQuery(START, { ...START, rows: 'chosen' })).toBe(false);
  });

  it('has whole codes of a level, also when only a part was chosen', () => {
    const at = (rows: Query['rows'], ...products: string[]) =>
      byLevel({ ...START, rows, products }).products;
    expect(at('HS4', '76061193', '76061292')).toEqual(['7606']);
    expect(at('HS2', '7604', '8708')).toEqual(['76', '87']);
    expect(at('HS6', '7601')).toContain('760110');
    expect(at('detail', '76061193')).toEqual(['76061193']);
    expect(at('chosen', '76061193')).toEqual(['76061193']);
    expect(explorerStep({ ...START, rows: 'HS4' })).toMatchObject({
      view: 'trade_totals',
      parameters: { codes: '7606' },
    });
    expect(toQuery({ rows: 'HS4' }).rows).toBe('HS4');
    // A chapter has no report of its own.
    expect(breakdownOf(byLevel({ ...START, rows: 'HS2' }))).toBeUndefined();
  });

  it('says what it is about', () => {
    expect(say({ ...START, reporter: 'members', rows: 'chosen', partners: ['intra_eu'] })).toBe(
      'Each member state: imports from EU countries: 76061193, 76061292 (added up), Jan 2024 to Sep 2026',
    );
  });

  it('asks the database for the same thing', () => {
    expect(explorerStep(query)).toMatchObject({
      view: 'trade_totals',
      parameters: {
        codes: '7606',
        partners: 'extra_eu',
        flow: '1',
        first: '2024-01-01',
        last: '2026-09-01',
      },
      need: { pull: 5 },
    });
    expect(explorerStep(START).parameters.partners).toBe('CN,TR,CH,NO');
  });

  it('is made from a report without losing its settings', () => {
    const made = queryOf(report('D'), { ...defaultsOf('D'), partners: 'intra_eu', reporter: 'DE' });
    expect(made).toMatchObject({
      products: ['7606'],
      partners: ['intra_eu'],
      reporter: 'DE',
      from: '2023-01',
    });
    expect(queryOf(report('E'), defaultsOf('E'))).toMatchObject({
      products: ['7604', '7608'],
      partners: ['TR'],
      reporter: 'members',
    });
    // And back again.
    expect(breakdownOf(made)?.choice).toEqual({
      heading: '7606',
      reporter: 'DE',
      flow: 'import',
      partners: 'intra_eu',
    });
  });
});

test('“Open as report” says everything that the report shows beyond the query', () => {
  const exact = { ...START, products: ['7606'], partners: ['extra_eu'], from: '2025-01' };
  expect(breakdownOf(exact)?.wider).toEqual([]);
  expect(breakdownOf({ ...exact, products: ['76061292'] })?.wider).toEqual([
    'every product of 7606',
  ]);
  // All codes of a heading are the heading.
  expect(breakdownOf({ ...exact, products: detailedCodes(['7606']) })?.wider).toEqual([]);
  expect(breakdownOf({ ...exact, partners: ['CN', 'TR'] })).toMatchObject({
    choice: { partners: 'extra_eu' },
    wider: ['the largest of countries outside the EU'],
  });
  expect(breakdownOf({ ...exact, partners: ['CN', 'DE'] })?.choice.partners).toBe('all');
  expect(breakdownOf({ ...exact, partners: [] })).toMatchObject({
    choice: { partners: 'all' },
    wider: [],
  });
  expect(breakdownOf({ ...exact, from: '2024-01' })?.wider).toEqual([
    '2025 and 2026 up to Sep 2026',
  ]);
  expect(breakdownOf({ ...exact, products: ['7606', '7607'] })).toBeUndefined();
  expect(breakdownOf({ ...exact, reporter: 'members' })).toBeUndefined();
});

describe('months outside the shared base', () => {
  const pull = (more: Partial<Pull>): Pull => ({
    id: 1,
    name: '',
    query: START,
    reporter: 'EU27_2020',
    flow: '1',
    products: detailedCodes(['7604']),
    partners: [],
    first: '2017-01',
    last: '2017-12',
    newest: '2017-12',
    extracted: '2026-12-28T05:18:23Z',
    rows: 1,
    ...more,
  });
  const query = { ...START, products: ['7604'], partners: ['CN'], from: '2017-11' };

  it('counts months over new year', () => {
    expect(monthsOf('2017-11', '2018-02')).toEqual(['2017-11', '2017-12', '2018-01', '2018-02']);
  });

  it('are missing unless pulls cover every code and partner', () => {
    expect(missingMonths({ ...query, from: '2018-01' }, [])).toEqual([]);
    expect(missingMonths(query, [])).toEqual(['2017-11', '2017-12']);
    expect(missingMonths(query, [pull({})])).toEqual([]);
    expect(missingMonths(query, [pull({ last: '2017-11' })])).toEqual(['2017-12']);
    expect(missingMonths(query, [pull({ flow: '2' })])).toHaveLength(2);
    expect(missingMonths(query, [pull({ reporter: 'DE' })])).toHaveLength(2);
    expect(missingMonths(query, [pull({ partners: ['CN'] })])).toEqual([]);
    // One country is not the whole world, and one code not the heading.
    expect(missingMonths({ ...query, partners: [] }, [pull({ partners: ['CN'] })])).toHaveLength(2);
    expect(
      missingMonths({ ...query, partners: ['extra_eu'] }, [pull({ partners: ['CN'] })]),
    ).toHaveLength(2);
    expect(missingMonths(query, [pull({ products: ['76042910'] })])).toHaveLength(2);
    // Two pulls together.
    expect(
      missingMonths(query, [pull({ last: '2017-11' }), pull({ id: 2, first: '2017-12' })]),
    ).toEqual([]);
    expect(missingMonths({ ...query, from: '2026-01', to: '2026-10' }, [])).toEqual(['2026-10']);
  });

  it('that Eurostat had not published are still missing', () => {
    const newest = { ...query, from: '2026-09', to: '2026-11' };
    const early = pull({ first: '2026-09', last: '2026-11', newest: '2026-10' });
    expect(missingMonths(newest, [early])).toEqual(['2026-11']);
    expect(missingMonths(newest, [pull({ ...early, newest: '' })])).toEqual(['2026-10', '2026-11']);
    // Its own figures can be seen, with a warning.
    expect(covers(early, newest)).toBe(true);
    expect(incomplete(newest, [early])).toMatch(/after Sep 2026.*too low.*after Oct 2026/);
    expect(incomplete({ ...newest, to: '2026-10' }, [early])).not.toMatch(/no figures/);
    expect(incomplete(query, [pull({})])).toBeUndefined();
  });

  it('come from the newest pull that has them, and from no other', () => {
    const other = pull({ id: 2, products: ['76011010'] });
    const ids = (some: Pull[], more: Partial<Query> = {}) =>
      pullsFor({ ...query, ...more }, some).map(({ id }) => id);
    expect(ids([pull({}), other])).toEqual([1]);
    expect(ids([pull({}), pull({ id: 3 })])).toEqual([3]);
    expect(ids([pull({}), pull({ id: 3, partners: ['CN'] })])).toEqual([3]);
    expect(ids([pull({}), pull({ id: 3, partners: ['TR'] })])).toEqual([1]);
    // For all countries outside the EU, both have a part.
    expect(ids([pull({}), pull({ id: 3, partners: ['TR'] })], { partners: ['extra_eu'] })).toEqual([
      1, 3,
    ]);
    expect(ids([pull({}), pull({ id: 3, partners: ['DE'] })], { partners: ['extra_eu'] })).toEqual([
      1,
    ]);
    // The newest one for China replaces the one before it.
    const china = [2, 3].map((id) => pull({ id, partners: ['CN'] }));
    expect(ids([pull({}), ...china], { partners: [] })).toEqual([1, 3]);
    // Two that have one partner each leave nothing for an older one.
    const each = [pull({ id: 2, partners: ['CN'] }), pull({ id: 3, partners: ['TR'] })];
    expect(ids([pull({}), ...each], { partners: ['CN', 'TR'] })).toEqual([2, 3]);
  });

  it('are refused when a pull in the address has only a part', () => {
    expect(covers(pull({}), { ...query, to: '2017-12' })).toBe(true);
    expect(covers(pull({}), { ...query, to: '2018-01' })).toBe(false);
    expect(covers(pull({ products: ['76042910'] }), { ...query, to: '2017-12' })).toBe(false);
    expect(covers(pull({ partners: ['TR'] }), { ...query, to: '2017-12' })).toBe(false);
  });

  it('stay complete when Eurostat adds a code later', () => {
    // A code that is new in 2022, and an extract from before and after that.
    const code = '76042910';
    const product = catalog().products.find((one) => one.code === code);
    if (!product) throw new Error(code);
    const before = product.first_month;
    const products = detailedCodes(['7604']).filter((one) => one !== code);
    const early = { ...query, products: ['7604'], partners: ['CN'], to: '2017-12' };
    const asked = { ...START, products: ['7604'] };
    const old = pull({ query: asked, products, extracted: '2021-12-20T00:00:00Z' });
    expect(covers(old, early)).toBe(false);
    product.first_month = '2022-01';
    try {
      expect(covers(old, early)).toBe(true);
      expect(missingMonths(early, [old])).toEqual([]);
      // An extract of something else says nothing about the new code.
      const other = {
        ...old,
        query: { ...START, products: ['7606'] },
        products: detailedCodes(['7606']),
      };
      expect(covers(other, { ...early, products: [code] })).toBe(false);
      // It should have asked for the code.
      expect(
        covers(pull({ query: asked, products, extracted: '2022-01-20T00:00:00Z' }), early),
      ).toBe(false);
    } finally {
      product.first_month = before;
    }
  });

  it('are the only months that use pulls', () => {
    const inside = pull({ id: 3, first: '2020-01', last: '2020-12' });
    expect(pullsFor(query, [pull({}), inside]).map(({ id }) => id)).toEqual([1]);
    expect(pullsFor({ ...query, pull: 3 }, [pull({}), inside]).map(({ id }) => id)).toEqual([3]);
  });
});

describe('requests to Eurostat', () => {
  const cells = (url: string) => {
    const [, partner = '', products = '', , indicators = ''] =
      /M\.[^.]+\.([^.]*)\.([^.]+)\.(\d)\.([^?]+)/.exec(url) ?? [];
    const { searchParams } = new URL(url);
    const months = monthsOf(
      searchParams.get('startPeriod') ?? '',
      searchParams.get('endPeriod') ?? '',
    );
    const count = (list: string) => list.split('+').length;
    return (partner ? count(partner) : 278) * count(products) * count(indicators) * months.length;
  };

  it('are one address for a small query', () => {
    expect(
      requestsFor({
        ...START,
        products: ['76042910'],
        partners: ['TR'],
        from: '2015-01',
        to: '2017-12',
      }),
    ).toEqual([
      'https://ec.europa.eu/eurostat/api/comext/dissemination/sdmx/2.1/data/DS-045409/' +
        'M.EU27_2020.TR.76042910.1.VALUE_IN_EUROS+QUANTITY_IN_100KG?format=SDMX-CSV&startPeriod=2015-01&endPeriod=2017-12',
    ]);
  });

  it('are split so that Eurostat answers directly, and together ask for everything once', () => {
    const query = {
      ...START,
      products: ['7606', '8708'],
      partners: [],
      from: '2015-01',
      to: '2017-12',
    };
    const urls = requestsFor(query);
    expect(urls.length).toBeGreaterThan(3);
    for (const url of urls) expect(cells(url)).toBeLessThanOrEqual(500_000);
    expect(urls.reduce((sum, url) => sum + cells(url), 0)).toBe(
      278 * 2 * 36 * detailedCodes(['7606', '8708']).length,
    );
  });

  it('ask for all partners when a trade area is chosen, and refuse what is too much', () => {
    expect(requestsFor({ ...START, partners: ['extra_eu', 'CN'] })[0]).toContain('EU27_2020..');
    expect(tooLarge(START)).toBe(false);
    expect(
      tooLarge({ ...START, products: ['7606', '8708', '7616'], partners: [], from: '2002-01' }),
    ).toBe(true);
  });
});

it('lists countries without any trade last, and says so', () => {
  const without = countryOptions.findIndex(({ label }) =>
    label.startsWith('(no trade since 2018)'),
  );
  expect(without).toBeGreaterThan(0);
  expect(countryOptions.slice(without).every(({ label }) => label.startsWith('(no trade'))).toBe(
    true,
  );
  expect(countryOptions.slice(0, without).some(({ value }) => value === 'TR')).toBe(true);
});
