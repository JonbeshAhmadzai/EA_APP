/** Every screen and state: accessible, complete, and with the figures of the queries. */
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import {
  expect,
  expectAccessible,
  expected,
  expectMessage,
  here,
  LATEST,
  open,
  prepare,
  ready,
  serve,
  shown,
  summary,
  test,
  THEMES,
  useTheme,
  type Question,
} from './app';

const SCREENS = {
  home: '/',
  extract: '/extract',
  file: '/analysis/file',
  explorer: '/explorer',
  analysis: '/analysis',
  'report-a': '/analysis/division_summary',
  'report-b': '/analysis/monthly_trend',
  'report-c': '/analysis/partner_product_detail',
  'report-d': '/analysis/cn8_breakdown',
  'report-e': '/analysis/supplier_destinations',
  'report-f': '/analysis/extra_intra',
  'report-g': '/analysis/country_focus',
  workspace: '/workspace',
  presets: '/presets',
  codes: '/codes',
  status: '/status',
  help: '/help',
  login: '/login',
};
/** `SCREENSHOTS=1 pnpm test:e2e` makes pictures. Some of their figures are invented, so they are not kept. */
const FOLDER = here('../test-data/pictures/');

test.use({ viewport: { width: 1440, height: 900 } });

async function picture(page: Page, name: string) {
  if (!process.env.SCREENSHOTS) return;
  // A higher window, so that the status line is at the bottom. Long reports are cut off after their first chart.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: 1440, height: Math.min(Math.max(height, 900), 1500) });
  await page.screenshot({ path: join(FOLDER, `${name}.png`) });
  await page.setViewportSize({ width: 1440, height: 900 });
}

for (const theme of THEMES) {
  for (const names of [
    ['home', 'extract', 'file', 'explorer', 'analysis', 'workspace', 'presets'],
    ['report-a', 'report-b', 'report-c', 'report-d'],
    ['report-e', 'report-f', 'report-g', 'codes', 'status', 'help', 'login'],
  ] as const)
    test(`every screen is accessible, ${theme}: ${names.join(', ')}`, async ({ page }) => {
      test.setTimeout(90_000);
      const errors: string[] = [];
      page.on('pageerror', ({ message }) => errors.push(message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await useTheme(page, theme);
      for (const name of names) {
        await page.goto(SCREENS[name]);
        await ready(page);
        if (name === 'home' || (name.startsWith('report-') && name !== 'report-g'))
          await expect(page.locator('figure svg').first()).toBeVisible();
        if (name === 'explorer') await expect(page.getByRole('gridcell').first()).toBeVisible();
        await expectAccessible(page, name);
        await picture(page, `${name}-${theme}`);
      }
      expect(errors).toEqual([]);
    });

  test(`every state is accessible, ${theme}`, async ({ browser, baseURL }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const outside = await prepare(context, { onboarded: false });
    const page = await context.newPage();
    await useTheme(page, theme);
    const check = async (name: string) => {
      await expectAccessible(page, name);
      await picture(page, `state-${name}-${theme}`);
    };

    // No connection at the very first visit.
    outside.down = true;
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await check('cannot-start');
    outside.down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await check('first-run');
    await page.getByRole('button', { name: 'Choose a report' }).click();
    await expect(page).toHaveURL(/\/analysis$/);

    // While the figures come.
    let go: (() => void) | undefined;
    const held = new Promise<void>((resolve) => (go = resolve));
    await context.route('**/fact_trade/hs2=87/**', async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto('/analysis/division_summary?group=automotive_parts');
    await expect(page.getByText('Loading Division summary')).toBeVisible();
    await check('loading');
    go?.();
    await expect(page.getByRole('table').first()).toBeVisible();

    await open(page, '/analysis/division_summary?group=bauxite&reporter=MT&flow=export');
    await expect(page.getByText('No trade recorded for these settings')).toBeVisible();
    await check('empty');

    // Not from the files that are already in this browser.
    await page.evaluate(() => caches.delete('base-v1'));
    await context.route('**/fact_trade/hs2=28/**', (route) => route.fulfill({ status: 503 }));
    await open(page, '/analysis/division_summary?group=alumina');
    await expect(page.getByText('The figures could not be loaded')).toBeVisible();
    await check('error');
    await context.unroute('**/fact_trade/hs2=28/**');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('table').first()).toBeVisible();

    await open(page, '/analysis/no_such_report');
    await expect(page.getByText('There is no report “no_such_report”')).toBeVisible();
    await check('unknown-report');

    await open(page, '/analysis/country_focus');
    await page.getByRole('button', { name: 'Save as preset' }).click();
    await page.getByRole('button', { name: 'Save preset' }).click();
    await expectMessage(page, 'Preset saved.');
    await page.getByRole('link', { name: 'Presets' }).click();
    await page.getByRole('button', { name: /^Delete / }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await check('confirm');

    await open(page, '/explorer');
    await page.getByRole('button', { name: 'Partners 4 selected' }).click();
    await expect(page.getByPlaceholder('Search by name or code')).toBeFocused();
    await expect(page.getByRole('dialog').getByRole('option').first()).toHaveText(/China/);
    await check('picker');
    await page.keyboard.type('qqqq');
    await expect(page.getByText('Nothing found.')).toBeVisible();
    await expectAccessible(page, 'picker without results');
    await page.keyboard.press('Escape');

    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder('Search reports, presets and pages')).toBeFocused();
    await check('search');
    expect(outside.refused).toEqual([]);
    await context.close();
  });
}

test('a browser without a kept workspace still shows every report, and says so', async ({
  page,
}) => {
  // Firefox and Safari don't have this property.
  await page.addInitScript(() => {
    delete (Navigator.prototype as { userAgentData?: unknown }).userAgentData;
  });
  await open(page, '/analysis/division_summary?group=scrap');
  await expect(page.getByText('Use Chrome or Edge to save your workspace')).toBeVisible();
  await expect(page.getByRole('table').first()).toBeVisible();
  await expectAccessible(page, 'other browser');
});

test('a workspace that can’t be opened doesn’t stop the reports, and can be replaced', async ({
  page,
}) => {
  await page.route('**/empty', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto('/empty');
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const file = await root.getFileHandle('workspace.duckdb', { create: true });
    const writer = await file.createWritable();
    await writer.write('This is not a database. '.repeat(1000));
    await writer.close();
  });
  await open(page, '/analysis/division_summary?group=scrap');
  await expect(page.getByText('Your workspace could not be opened')).toBeVisible();
  await expect(page.getByRole('table').first()).toBeVisible();
  await page.getByRole('link', { name: 'Workspace' }).click();
  await page.getByRole('button', { name: 'Start with an empty workspace' }).click();
  await page.getByRole('button', { name: 'Delete and start again' }).click();
  await expect(page.getByText('Your workspace could not be opened')).toHaveCount(0);
  await ready(page);
  await expect(page.getByText('Your workspace could not be opened')).toHaveCount(0);
});

test('a report keeps its settings, sentences and presets', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /for each product group/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Division summary');

  // Another measure: other figures, and the address keeps it.
  const total = page.getByRole('row', { name: /^Total/ }).first();
  const tonnes = await total.textContent();
  await page.getByRole('radio', { name: '€ thousand' }).check();
  await expect(total).not.toHaveText(String(tonnes));
  await page.reload();
  await expect(page.getByRole('radio', { name: '€ thousand' })).toBeChecked();

  // A sentence marks the cells that it quotes.
  const sentence = page.getByRole('button', { name: /was the largest named supplier/ }).first();
  await sentence.click();
  await expect(sentence).toHaveAttribute('aria-pressed', 'true');
  const marked = page.locator('td.outline-2');
  await expect(marked).toHaveCount(1);
  await expect(sentence).toContainText(String(await marked.textContent()));

  // Edit it, and restore it.
  const original = String(await sentence.textContent());
  await page.getByRole('button', { name: 'Edit sentence 1', exact: true }).first().click();
  await page.getByLabel('Sentence', { exact: true }).fill('My own words.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: /My own words/ })).toBeVisible();
  await page.getByRole('button', { name: 'Restore sentence 1' }).click();
  await expect(page.getByRole('button', { name: original })).toBeVisible();

  // Save a preset and find it back.
  await page.getByRole('button', { name: 'Save as preset' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('My summary');
  await page.getByRole('button', { name: 'Save preset' }).click();
  await page.getByRole('link', { name: 'Presets' }).click();
  await page.getByRole('link', { name: 'My summary', exact: true }).click();
  await expect(page.getByRole('radio', { name: '€ thousand' })).toBeChecked();
});

test('Home shows the totals of every product group, and follows its choices', async ({ page }) => {
  await page.goto('/');
  const groups = page.getByRole('table', { name: /^Product groups/ });
  const combinations = [
    ['import', 'qty_tonnes'],
    ['import', 'value_eur'],
    ['export', 'value_eur'],
    ['export', 'qty_tonnes'],
  ] as const;
  // In the order of config/views.yaml.
  const codes = {
    primary: '7601',
    extrusions: '7604,7608',
    wire: '7605',
    rolled_plate: '7606',
    rolled_foil: '7607',
    structures: '7610',
    scrap: '7602',
    alumina: '281820',
    bauxite: '2606',
    automotive_parts: '8708',
  };
  const answers = expected(
    combinations.flatMap(([flow, measure]) =>
      Object.values(codes).map((list) =>
        summary(list, { flow: flow === 'import' ? '1' : '2', measure }),
      ),
    ),
  );
  const ids = Object.keys(codes);
  for (const [index, [flow, measure]] of combinations.entries()) {
    const A = Object.fromEntries(
      ids.map((id, position) => [id, answers[index * ids.length + position] ?? []]),
    );
    await page.getByRole('radio', { name: flow === 'import' ? 'Imports' : 'Exports' }).check();
    await page
      .getByRole('radio', { name: measure === 'value_eur' ? '€ thousand' : 'Tonnes' })
      .check();
    const figures = Object.values(A).map((rows) => {
      const total = rows.find(({ kind }) => kind === 'total');
      return [
        shown(total?.ytd_prior, measure),
        shown(total?.ytd_current, measure),
        total?.pct_ytd === null ? '' : `${(Number(total?.pct_ytd) * 100).toFixed(1)}%`,
      ];
    });
    await expect
      .poll(() =>
        groups
          .locator('tbody tr')
          .evaluateAll((rows) =>
            rows.map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent)),
          ),
      )
      .toEqual(figures);
    // Every tile has the figures and the unit of its own group.
    const unit = measure === 'value_eur' ? '€ thousand' : 'tonnes';
    await expect(groups.getByRole('columnheader').first()).toHaveText(new RegExp(unit, 'i'));
    for (const [id, name] of [
      ['primary', 'Primary'],
      ['extrusions', 'Extrusions'],
      ['rolled_plate', 'Rolled: plates, sheets, strip'],
      ['scrap', 'Scrap'],
    ] as const) {
      const [, now, change] = figures[ids.indexOf(id)] ?? [];
      const tile = page.getByRole('button', { name: new RegExp(`^${name} .*%`) });
      await expect(tile).toContainText(`${String(now)} ${unit}`);
      await expect(tile).toContainText(String(change));
    }
    // The chart shows the partners of the chosen group.
    for (const [id, name] of [
      ['scrap', 'Scrap'],
      ['wire', 'Wire'],
    ] as const) {
      await groups.getByRole('button', { name }).click();
      const chart = page.getByRole('region', { name: `${name}: largest partners, ${unit}` });
      const names = (A[id] ?? []).filter(({ kind }) => kind === 'partner').map((row) => row.name);
      await expect
        .poll(async () =>
          (await chart.locator('svg text').allTextContents()).filter((text) =>
            names.includes(text),
          ),
        )
        .toEqual(names);
    }
  }
  await expect(page.getByRole('link', { name: 'All months' })).toHaveAttribute(
    'href',
    /monthly_trend\?flow=export&measure=qty_tonnes/,
  );
  await page.getByRole('radio', { name: '€ thousand' }).check();
  await groups.getByRole('button', { name: 'Scrap' }).click();
  const all = page.getByRole('link', { name: 'All figures' });
  await expect(all).toHaveAttribute('href', /measure=value_eur/);
  await all.click();
  await expect(page).toHaveURL(/division_summary\?.*flow=export.*#scrap$/);
  const opened = async () => {
    await expect(page.getByRole('heading', { name: /^Scrap/, level: 2 })).toBeInViewport();
    await expect(
      page.getByRole('navigation', { name: 'Blocks' }).locator('[aria-current]'),
    ).toHaveText('Scrap');
  };
  await opened();
  await page.reload();
  await opened();
});

test('the search opens reports, presets and pages', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const search = page.getByPlaceholder('Search reports, presets and pages');
  const open = async (words: string) => {
    await page.keyboard.press('Control+k');
    await expect(search).toBeFocused();
    await page.keyboard.type(words);
  };
  for (const [title, path] of [
    ['division summary', SCREENS['report-a']],
    ['monthly trend by partner', SCREENS['report-b']],
    ['partner and product detail', SCREENS['report-c']],
    ['cn8 breakdown with market share', SCREENS['report-d']],
    ['top eu destinations for a supplier', SCREENS['report-e']],
    ['extra-eu and intra-eu', SCREENS['report-f']],
    ['country focus', SCREENS['report-g']],
  ] as const) {
    await open(title);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.locator('main')).toBeFocused();
  }
  // What was open before comes back with its settings.
  await page.getByRole('radio', { name: 'Exports' }).check();
  await page.getByRole('button', { name: 'Save as preset' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Zebra');
  await page.keyboard.press('Enter');
  await expectMessage(page, 'Preset saved.');
  await open('zebra');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/country_focus\?.*flow=export/);
  await expect(page.getByRole('radio', { name: 'Exports' })).toBeChecked();
  await open('data explorer');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/explorer/);
  await open('data status');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/status/);
  await open('qqqq');
  await expect(page.getByText('Nothing found.')).toBeVisible();
  await expectAccessible(page, 'search without results');
  await page.keyboard.press('Escape');
  await expect(search).toHaveCount(0);
  const button = page.getByRole('button', { name: /^Search reports/ });
  await button.click();
  await expect(search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
});

test('the tabs of a report open a block and follow the page', async ({ page }) => {
  await page.goto('/analysis/division_summary');
  const tabs = page.getByRole('navigation', { name: 'Blocks' });
  const current = tabs.locator('[aria-current]');
  await expect(current).toHaveText('Primary');
  await tabs.getByRole('link', { name: 'Scrap' }).click();
  await expect(current).toHaveText('Scrap');
  // The heading is not behind the settings, which stay in view.
  const bar = await tabs.boundingBox();
  const title = await page.getByRole('heading', { name: /^Scrap/, level: 2 }).boundingBox();
  expect(title?.y).toBeGreaterThan(Number(bar?.y) + Number(bar?.height));
  await expect(page.getByRole('radio', { name: 'Exports' })).toBeInViewport();
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect(current).toHaveText('Automotive parts');
});

test('the core flow works with the keyboard alone', async ({ page }) => {
  await open(page, '/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to the content' })).toBeFocused();
  const reach = async (name: string | RegExp, role: 'link' | 'button' | 'radio') => {
    const target = page.getByRole(role, { name }).first();
    for (let presses = 0; presses < 60; presses += 1) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`The keyboard doesn't reach ${String(name)}`);
  };
  await reach(/Which member states trade most/, 'link');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Top EU destinations for a supplier',
  );
  await reach(/^Partner Türkiye/, 'button');
  await page.keyboard.press('Enter');
  await page.keyboard.type('norw');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Partner Norway/ })).toBeFocused();
  await reach('Imports', 'radio');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Exports' })).toBeChecked();
});

test('typing a code and Enter chooses exactly that country or product', async ({ page }) => {
  await page.goto('/analysis/partner_product_detail');
  for (const [list, typed, chosen] of [
    ['Partner', 'NO', 'Norway'],
    ['Partner', 'us', 'United States'],
    ['Partner', 'DE', 'Germany'],
    ['Partner', 'CH', 'Switzerland'],
    ['Product', '7608', '7608'],
    ['Product', '7606', '7606'],
    ['Product', '76042910', '76042910'],
  ] as const) {
    const picker = page.getByRole('button', { name: new RegExp(`^${list} `) });
    await picker.click();
    await expect(page.getByPlaceholder('Search by name or code')).toBeFocused();
    await page.keyboard.type(typed);
    await page.keyboard.press('Enter');
    await expect(picker).toHaveText(chosen);
  }
});

test('a mistyped block in the address does no harm', async ({ page }) => {
  for (const hash of ['%E0', '100%', 'nothing']) {
    await page.goto('about:blank');
    await page.goto(`/analysis/division_summary#${hash}`);
    await expect(page.getByRole('table').first()).toBeInViewport();
  }
});

test('a marked cell is never behind the header of its table', async ({ page }) => {
  await page.goto('/analysis/partner_product_detail');
  const sentences = page.getByRole('region', { name: 'Key findings' }).locator('[aria-pressed]');
  // Down to the last months, then back up to an early one.
  await sentences.first().click();
  await sentences.filter({ hasText: 'The highest month' }).click();
  const cell = page.locator('td.outline-2');
  await expect(cell).toHaveCount(1);
  await expect
    .poll(() =>
      cell.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return [top + 4, top + height - 4].every((y) =>
          element.contains(document.elementFromPoint(left + width / 2, y)),
        );
      }),
    )
    .toBe(true);
});

test('numbers and months along a chart don’t touch and are not cut off', async ({ page }) => {
  for (const path of ['/', '/analysis/division_summary?measure=value_eur']) {
    await page.goto(path);
    await expect(page.locator('figure svg').first()).toBeVisible();
    const wrong = await page.locator('figure svg').evaluateAll((charts) =>
      charts.flatMap((chart) => {
        const edge = chart.getBoundingClientRect();
        const labels = [...chart.querySelectorAll('text')]
          .filter(({ textContent }) => /^[\d,]+$|^[A-Z][a-z]{2} 20\d\d$/.test(textContent))
          .map((label) => ({ text: label.textContent, box: label.getBoundingClientRect() }));
        return labels.filter(
          ({ box }) =>
            box.right > edge.right + 0.5 ||
            labels.some(
              (other) =>
                Math.abs(other.box.top - box.top) < 3 &&
                other.box.left > box.left &&
                other.box.left - box.right < 3,
            ),
        );
      }),
    );
    expect(wrong.map(({ text }) => text)).toEqual([]);
  }
});

test('from a country to one of its products', async ({ page }) => {
  await page.goto('/analysis/country_focus');
  await page.getByRole('link', { name: 'Extrusions' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Partner and product detail');
  await expect(page).toHaveURL(/partner=NO/);
  await expect(page).toHaveURL(/product=extrusions/);
});

test('extracting asks first, and says where the figures come from', async ({ page }) => {
  await page.goto('/explorer');
  await expect(page.getByRole('gridcell').first()).toBeVisible();
  await page.getByRole('button', { name: 'Extract from Eurostat' }).click();
  await expect(page.getByRole('dialog')).toContainText('76061193, 76061292');
  await page.getByRole('button', { name: 'Cancel' }).click();
  // Months before the shared base can only be extracted.
  await page.getByLabel('From month').fill('2015-01');
  await expect(page.getByRole('button', { name: 'Show data' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Extract from Eurostat' })).toBeEnabled();
});

test('results always say which query they answer, and presets keep theirs', async ({ page }) => {
  await page.goto('/explorer');
  const results = page.getByRole('region', { name: 'Results' });
  await expect(results.getByRole('heading')).toHaveText(
    'EU27 imports from China, Türkiye, Switzerland, Norway: 76061193, 76061292, Jan 2024 to Sep 2026',
  );
  await page.getByLabel('Reporter').selectOption('DE');
  await page.getByRole('radio', { name: 'Exports' }).check();
  await expect(results.getByText('You changed the settings')).toBeVisible();
  await page.getByRole('button', { name: 'Show data' }).click();
  await expect(results.getByRole('heading')).toContainText('Germany exports to');
  await expect(results.getByRole('gridcell')).toHaveCount(0);

  await page.getByRole('button', { name: 'Save as preset' }).click();
  await page.getByRole('link', { name: 'Presets' }).click();
  await page.getByRole('link', { name: 'Query of 76061193, 76061292', exact: true }).click();
  await expect(page.getByLabel('Reporter')).toHaveValue('DE');
  await expect(page.getByRole('radio', { name: 'Exports' })).toBeChecked();

  await page.getByRole('button', { name: 'Open as report' }).click();
  await expect(page).toHaveURL(/cn8_breakdown\?.*reporter=DE/);
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('link', { name: /^Germany exports to/ }).first()).toBeVisible();
});

test('every report shows the figures of its flow and measure, with its notes', async ({ page }) => {
  const combinations = ['1', '2'].flatMap((flow) =>
    ['qty_tonnes', 'value_eur'].map((measure) => ({ flow, measure })),
  );
  const answers = expected(
    combinations.map(({ flow, measure }): Question => [
      'supplier_destinations',
      { latest: LATEST, partner: 'TR', codes: '7604,7608', top_n: 10, flow, measure },
    ]),
  );
  for (const [index, { flow, measure }] of combinations.entries()) {
    const name = flow === '1' ? 'import' : 'export';
    await page.goto(`/analysis/supplier_destinations?flow=${name}&measure=${measure}`);
    await expect(page.getByRole('row', { name: /^EU27 total/ })).toContainText(
      shown(answers[index]?.at(-1)?.y, measure),
    );
    await expect(page.locator('main footer')).toContainText('Eurostat Comext DS-045409');
    await expect(page.getByText('Türkiye doesn’t report to Comext')).toBeVisible();
  }
});

test('no report cuts off a column on a computer screen', async ({ page }) => {
  test.setTimeout(120_000);
  const widths = [1280, 1440];
  await open(page, '/explorer');
  await expect(page.getByRole('gridcell').first()).toBeVisible();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    const headers = await page
      .locator('.ag-header-cell-text')
      .evaluateAll((texts) =>
        texts.filter((text) => text.scrollWidth > text.clientWidth).map((text) => text.textContent),
      );
    expect(headers, `explorer at ${String(width)} px`).toEqual([]);
  }
  for (const [name, path] of Object.entries(SCREENS)) {
    if (!name.startsWith('report-')) continue;
    await open(page, path);
    for (const [flow, measure] of [
      ['Imports', 'Tonnes'],
      ['Imports', '€ thousand'],
      ['Exports', '€ thousand'],
      ['Exports', 'Tonnes'],
    ] as const) {
      await page.getByRole('radio', { name: flow }).check();
      await page.getByRole('radio', { name: measure }).check();
      await ready(page);
      await expect(page.getByRole('table').first()).toBeVisible();
      for (const width of widths) {
        await page.setViewportSize({ width, height: 800 });
        const cut = await page.getByRole('table').evaluateAll((tables) =>
          tables
            .map((table) => table.parentElement)
            .filter((box) => box && box.scrollWidth > box.clientWidth)
            .map((box) => box?.getAttribute('aria-label')),
        );
        expect(cut, `${name}, ${flow}, ${measure} at ${String(width)} px`).toEqual([]);
      }
    }
  }
});

test('the keyboard keeps its place after dialogs and editing', async ({ page }) => {
  await page.goto('/analysis/country_focus');
  const save = page.getByRole('button', { name: 'Save as preset' });
  await save.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(save).toBeFocused();
  const pencil = page.getByRole('button', { name: 'Edit sentence 2' });
  await pencil.click();
  await page.keyboard.press('Escape');
  await expect(pencil).toBeFocused();
  await pencil.click();
  await page.getByLabel('Sentence', { exact: true }).fill('Mine.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(pencil).toBeFocused();
  // Enter renames. After deleting, the button is gone.
  await save.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Enter');
  await expectMessage(page, 'Preset saved.');
  await page.getByRole('link', { name: 'Presets' }).click();
  await page.getByRole('button', { name: /^Rename / }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('New name');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'New name' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete New name' }).click();
  await page.getByRole('button', { name: 'Delete preset' }).click();
  await expect(page.getByRole('link', { name: 'New name' })).toHaveCount(0);
  await expect(page.locator('main')).toBeFocused();
});

const GALLERY = here('../gallery/');
test.describe('component gallery', () => {
  // One server for both.
  test.describe.configure({ mode: 'default' });
  let server: Server;
  test.beforeAll(async () => {
    server = await serve(GALLERY, 4176);
  });
  test.afterAll(() => {
    server.close();
  });

  for (const theme of THEMES) {
    test(`every component is accessible, ${theme}`, async ({ page }) => {
      test.setTimeout(90_000);
      const meta = JSON.parse(readFileSync(join(GALLERY, 'meta.json'), 'utf8')) as {
        stories: Record<string, unknown>;
      };
      const stories = Object.keys(meta.stories);
      expect(stories.length).toBeGreaterThanOrEqual(15);
      for (const story of stories) {
        await page.goto(`http://localhost:4176/?story=${story}&theme=${theme}&mode=preview`);
        await expect(page.locator('h1, [role=dialog]').first()).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expectAccessible(page, story);
      }
    });
  }
});

test('the menu opens, stays open, and leaves room for a report', async ({ page }) => {
  await open(page, '/analysis/division_summary');
  await page.getByRole('button', { name: 'Wide menu' }).click();
  await expect(page.getByText('About the data')).toBeVisible();
  await expectAccessible(page, 'wide menu');
  await page.reload();
  await ready(page);
  await expect(page.getByRole('button', { name: 'Slim menu' })).toBeVisible();
  await expect(page.getByRole('table').first()).toBeVisible();
  // Nothing sticks out of the window.
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBe(0);
  await page.getByRole('link', { name: 'Get data' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Get data');
});

test('an example fills in the form of Get data, and asks Eurostat nothing', async ({ page }) => {
  await open(page, '/extract');
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('ec.europa.eu')) asked.push(request.url());
  });
  await page.getByRole('button', { name: /^Foil from China and Türkiye/ }).click();
  await expect(page.getByRole('radio', { name: 'HS6' })).toBeChecked();
  await expect(page.getByRole('button', { name: /^Products/ })).toContainText('7607');
  await expect(page.getByRole('button', { name: /^Partners/ })).toContainText('China');
  await expect(page.getByRole('button', { name: 'Get data from Eurostat' })).toBeEnabled();
  await page.getByRole('button', { name: /^All aluminium, by heading/ }).click();
  await expect(page.getByRole('button', { name: /^Partners/ })).toContainText('All partners');
  await expect(page.getByRole('button', { name: 'Get data from Eurostat' })).toBeEnabled();
  expect(asked).toEqual([]);
});

test('the login page says that accounts are not connected, and sends nothing', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('someone@example.com');
  await page.getByLabel('Password', { exact: true }).fill('not-a-password');
  await page.getByRole('button', { name: 'Show the password' }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
  const sent: string[] = [];
  page.on('request', (request) => sent.push(request.url()));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Accounts are not connected yet')).toBeVisible();
  expect(sent).toEqual([]);
  expect(page.url()).toMatch(/\/login$/);
  await page.getByRole('link', { name: 'without signing in' }).click();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
});
