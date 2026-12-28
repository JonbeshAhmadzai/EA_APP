import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SCREENS = {
  home: '/',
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
};
const THEMES = ['light', 'dark'] as const;
/** `SCREENSHOTS=1 pnpm test:e2e` renews the pictures. */
const FOLDER = fileURLToPath(new URL('../../docs/handover/phase-9/', import.meta.url));

test.use({ viewport: { width: 1440, height: 900 } });

async function start(page: Page, theme: string, onboarded = true) {
  await page.addInitScript(
    ([theme, onboarded]) => {
      localStorage.setItem('theme', String(theme));
      if (onboarded) localStorage.setItem('onboarded', 'yes');
    },
    [theme, onboarded],
  );
}

/** The page has loaded its figures, fonts and charts. */
async function ready(page: Page) {
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.getByText(/^(Loading|Running|Preparing) /)).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

async function expectAccessible(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');
  expect(
    bad.map(({ id, nodes }) => `${id}: ${nodes[0]?.html ?? ''} ${nodes[0]?.failureSummary ?? ''}`),
    name,
  ).toEqual([]);
}

async function picture(page: Page, name: string) {
  if (!process.env.SCREENSHOTS) return;
  // A higher window, so that the status line is at the bottom. Long reports are cut off after their first chart.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: 1440, height: Math.min(Math.max(height, 900), 1500) });
  await page.screenshot({ path: join(FOLDER, `${name}.png`) });
  await page.setViewportSize({ width: 1440, height: 900 });
}

for (const theme of THEMES) {
  test(`every screen is accessible, ${theme}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', ({ message }) => errors.push(message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await start(page, theme);
    for (const [name, path] of Object.entries(SCREENS)) {
      await page.goto(path);
      await ready(page);
      if (name === 'home' || (name.startsWith('report-') && name !== 'report-g'))
        await expect(page.locator('figure svg').first()).toBeVisible();
      if (name === 'explorer') await expect(page.getByRole('gridcell').first()).toBeVisible();
      await expectAccessible(page, name);
      await picture(page, `${name}-${theme}`);
    }
    expect(errors).toEqual([]);
  });

  test(`every state is accessible, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await start(page, theme, false);
    await page.goto('/');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectAccessible(page, 'first run');
    await picture(page, `state-first-run-${theme}`);
    await page.getByRole('button', { name: 'Choose a report' }).click();
    await expect(page).toHaveURL(/\/analysis$/);

    await page.getByRole('link', { name: 'Division summary' }).click();
    const show = async (state: string) => {
      await page.getByRole('button', { name: 'Prototype' }).click();
      await page.getByLabel('Show screens as').selectOption(state);
    };
    for (const [state, text] of [
      ['loading', 'Loading Division summary'],
      ['empty', 'No trade recorded for these settings'],
      ['error', 'The figures could not be loaded'],
      ['offline', 'Offline: cached data'],
      ['browser', 'Use Chrome or Edge to save your workspace'],
    ] as const) {
      await show(state);
      await expect(page.getByText(text).first()).toBeVisible();
      await expectAccessible(page, state);
      await picture(page, `state-${state}-${theme}`);
    }

    await show('normal');
    await page.getByRole('link', { name: 'Presets' }).click();
    await page.getByRole('button', { name: /^Delete Example: extrusions/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectAccessible(page, 'confirm');
    await picture(page, `state-confirm-${theme}`);

    await page.goto('/explorer');
    await ready(page);
    await page.getByRole('button', { name: 'Partners 4 selected' }).click();
    await expect(page.getByPlaceholder('Search by name or code')).toBeFocused();
    await expect(page.getByRole('dialog').getByRole('option').first()).toHaveText(/China/);
    await expectAccessible(page, 'picker');
    await picture(page, `state-picker-${theme}`);
    await page.keyboard.type('qqqq');
    await expect(page.getByText('Nothing found.')).toBeVisible();
    await expectAccessible(page, 'picker without results');
    await page.keyboard.press('Escape');

    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder('Search reports, presets and pages')).toBeFocused();
    await expectAccessible(page, 'search');
    await picture(page, `state-search-${theme}`);
  });
}

test('the prototype can be clicked through', async ({ page }) => {
  await start(page, 'light');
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

  // Settings without example figures never show the wrong ones.
  await page.getByRole('radio', { name: 'Intra-EU' }).check();
  await expect(page.getByText('The prototype has no figures for these settings')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to the example' }).click();
  await expect(page.getByRole('table').first()).toBeVisible();
});

test('Home shows the totals of every product group, and follows its choices', async ({ page }) => {
  await start(page, 'light');
  await page.goto('/');
  const groups = page.getByRole('table', { name: /^Product groups/ });
  for (const [flow, measure] of [
    ['import', 'qty_tonnes'],
    ['import', 'value_eur'],
    ['export', 'value_eur'],
    ['export', 'qty_tonnes'],
  ] as const) {
    await page.getByRole('radio', { name: flow === 'import' ? 'Imports' : 'Exports' }).check();
    await page
      .getByRole('radio', { name: measure === 'value_eur' ? '€ thousand' : 'Tonnes' })
      .check();
    const file = new URL(`../src/prototype/data/${flow}-${measure}.json`, import.meta.url);
    const { A } = JSON.parse(readFileSync(file, 'utf8')) as {
      A: Record<
        string,
        { kind: string; name: string; ytd_prior: number; ytd_current: number; pct_ytd: number }[]
      >;
    };
    const whole = (value: number) =>
      Math.round(value / (measure === 'value_eur' ? 1000 : 1)).toLocaleString('en-GB');
    const expected = Object.values(A).map((rows) => {
      const total = rows.find(({ kind }) => kind === 'total');
      if (!total) throw new Error('No total');
      return [
        whole(total.ytd_prior),
        whole(total.ytd_current),
        `${(total.pct_ytd * 100).toFixed(1)}%`,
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
      .toEqual(expected);
    // Every tile has the figures and the unit of its own group.
    const unit = measure === 'value_eur' ? '€ thousand' : 'tonnes';
    await expect(groups.getByRole('columnheader').first()).toHaveText(new RegExp(unit, 'i'));
    for (const [id, name] of [
      ['primary', 'Primary'],
      ['extrusions', 'Extrusions'],
      ['rolled_plate', 'Rolled: plates, sheets, strip'],
      ['scrap', 'Scrap'],
    ] as const) {
      const [, now, change] = expected[Object.keys(A).indexOf(id)] ?? [];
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
  await start(page, 'light');
  await page.goto('/');
  await ready(page);
  const search = page.getByPlaceholder('Search reports, presets and pages');
  const open = async (words: string) => {
    await page.keyboard.press('Control+k');
    await expect(search).toBeFocused();
    await page.keyboard.type(words);
  };
  for (const [name, path] of Object.entries(SCREENS)) {
    if (!name.startsWith('report-')) continue;
    await page.goto(path);
    const title = String(await page.locator('h1').textContent());
    await page.goto('/');
    await ready(page);
    await open(title.toLowerCase());
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.locator('main')).toBeFocused();
  }
  // What was open before comes back with its settings.
  await page.getByRole('radio', { name: 'Exports' }).check();
  await page.getByRole('button', { name: 'Save as preset' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Zebra');
  await page.keyboard.press('Enter');
  await open('zebra');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/country_focus\?.*flow=export/);
  await expect(page.getByRole('radio', { name: 'Exports' })).toBeChecked();
  await open('two sheet');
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
  await start(page, 'light');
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
  await start(page, 'light');
  await page.goto('/');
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
  await start(page, 'light');
  await page.goto('/analysis/partner_product_detail');
  for (const [list, typed, chosen] of [
    ['Partner', 'NO', 'Norway'],
    ['Partner', 'us', 'United States'],
    ['Partner', 'DE', 'Germany'],
    ['Partner', 'CH', 'Switzerland'],
    ['Product', '7608', '7608'],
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
  await start(page, 'light');
  for (const hash of ['%E0', '100%', 'nothing']) {
    await page.goto('about:blank');
    await page.goto(`/analysis/division_summary#${hash}`);
    await expect(page.getByRole('table').first()).toBeInViewport();
  }
});

test('a marked cell is never behind the header of its table', async ({ page }) => {
  await start(page, 'light');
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
  await start(page, 'light');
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
  await start(page, 'light');
  await page.goto('/analysis/country_focus');
  await page.getByRole('link', { name: 'Extrusions' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Partner and product detail');
  await expect(page).toHaveURL(/partner=NO/);
  await expect(page).toHaveURL(/product=extrusions/);
});

test('extracting asks first, and says where the figures come from', async ({ page }) => {
  await start(page, 'light');
  await page.goto('/explorer');
  await expect(page.getByRole('gridcell').first()).toBeVisible();
  await page.getByRole('button', { name: 'Extract from Eurostat' }).click();
  await expect(page.getByRole('dialog')).toContainText('76061193, 76061292');
  await page.getByRole('button', { name: 'Extract', exact: true }).click();
  await expect(page.getByText('My pull', { exact: true })).toBeVisible();
  // Months before the shared base can only be extracted.
  await page.getByLabel('From month').fill('2015-01');
  await expect(page.getByRole('button', { name: 'Show data' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Extract from Eurostat' })).toBeEnabled();
});

test('results always say which query they answer, and presets keep theirs', async ({ page }) => {
  await start(page, 'light');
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
  await start(page, 'light');
  for (const flow of ['import', 'export'])
    for (const measure of ['qty_tonnes', 'value_eur']) {
      const file = new URL(`../src/prototype/data/${flow}-${measure}.json`, import.meta.url);
      const data = JSON.parse(readFileSync(file, 'utf8')) as { E: Record<string, number>[] };
      const y = Number(data.E.at(-1)?.y) / (measure === 'value_eur' ? 1000 : 1);
      await page.goto(`/analysis/supplier_destinations?flow=${flow}&measure=${measure}`);
      await expect(page.getByRole('row', { name: /^EU27 total/ })).toContainText(
        Math.round(y).toLocaleString('en-GB'),
      );
      await expect(page.locator('main footer')).toContainText('Eurostat Comext DS-045409');
      await expect(page.getByText('Türkiye doesn’t report to Comext')).toBeVisible();
    }
});

test('no report cuts off a column on a computer screen', async ({ page }) => {
  test.setTimeout(120_000);
  await start(page, 'light');
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/explorer');
    await expect(page.getByRole('gridcell').first()).toBeVisible();
    const headers = await page
      .locator('.ag-header-cell-text')
      .evaluateAll((texts) =>
        texts.filter((text) => text.scrollWidth > text.clientWidth).map((text) => text.textContent),
      );
    expect(headers, `explorer at ${String(width)} px`).toEqual([]);
    for (const [name, path] of Object.entries(SCREENS)) {
      if (!name.startsWith('report-')) continue;
      for (const query of [
        '',
        '?measure=value_eur',
        '?flow=export',
        '?flow=export&measure=value_eur',
      ]) {
        await page.goto(path + query);
        await ready(page);
        await expect(page.getByRole('table').first()).toBeVisible();
        const cut = await page.getByRole('table').evaluateAll((tables) =>
          tables
            .map((table) => table.parentElement)
            .filter((box) => box && box.scrollWidth > box.clientWidth)
            .map((box) => box?.getAttribute('aria-label')),
        );
        expect(cut, `${name}${query} at ${String(width)} px`).toEqual([]);
      }
    }
  }
});

test('the keyboard keeps its place after dialogs and editing', async ({ page }) => {
  await start(page, 'light');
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
  await page.goto('/presets');
  await page.getByRole('button', { name: /^Rename Example: extrusions/ }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('New name');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'New name' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete New name' }).click();
  await page.getByRole('button', { name: 'Delete preset' }).click();
  await expect(page.getByRole('link', { name: 'New name' })).toHaveCount(0);
  await expect(page.locator('main')).toBeFocused();
});

const GALLERY = fileURLToPath(new URL('../gallery/', import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

test.describe('component gallery', () => {
  let server: Server;
  test.beforeAll(async () => {
    server = createServer((request, response) => {
      const { pathname } = new URL(request.url ?? '/', 'http://localhost');
      try {
        const body = readFileSync(join(GALLERY, pathname === '/' ? 'index.html' : pathname));
        const type = TYPES[extname(pathname) || '.html'] ?? 'application/octet-stream';
        response.writeHead(200, { 'content-type': type }).end(body);
      } catch {
        response.writeHead(404).end();
      }
    });
    await new Promise<void>((resolve) => server.listen(4176, resolve));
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
