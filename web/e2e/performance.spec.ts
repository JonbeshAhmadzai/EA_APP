/** The budgets of section 5 of the brief. The figures come from this computer, so the network is not measured. */
import { chromium, type Page } from '@playwright/test';
import lighthouse, { desktopConfig as desktop } from 'lighthouse';
import { expect, open, prepare, ready, test } from './app';

test.describe.configure({ mode: 'default' });
test.use({ viewport: { width: 1440, height: 900 } });

/** From the click to the new figures on the screen, measured in the page. */
async function timed(page: Page, act: () => Promise<void>) {
  const start = await page.evaluate(() => performance.now());
  await act();
  await ready(page);
  return (await page.evaluate(() => performance.now())) - start;
}

test('the app opens and shows figures within the budgets', async ({ page }) => {
  const url = '/analysis/division_summary?group=extrusions';
  const table = page.getByRole('table').first();
  const load = async () => {
    const start = Date.now();
    await page.goto(url);
    await expect(page.getByRole('button', { name: 'Export to Excel' })).toBeVisible();
    const shell = Date.now() - start;
    await expect(table).toBeVisible();
    return { shell, figures: Date.now() - start };
  };
  const first = await load();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const again = await load();
  await ready(page);
  const measure = await timed(page, () => page.getByRole('radio', { name: '€ thousand' }).check());
  const flow = await timed(page, () => page.getByRole('radio', { name: 'Exports' }).check());
  const back = await timed(page, () => page.getByRole('radio', { name: 'Tonnes' }).check());
  console.log(JSON.stringify({ first, again, measure, flow, back }));
  expect(first.figures).toBeLessThan(5_000);
  expect(again.shell).toBeLessThan(2_500);
  for (const time of [measure, flow, back]) expect(time).toBeLessThan(1_000);
});

test('a table of 50,000 rows scrolls smoothly', async ({ page }) => {
  // Every product and partner of the test figures.
  await open(page, '/explorer?products=7604,7606,7607,7608,7610,7616&partners=&from=2022-01');
  await expect(page.getByRole('gridcell').first()).toBeVisible();
  const rows = await page.getByText(/^[\d,]+ rows$/).textContent();
  const result = await page
    .getByRole('gridcell')
    .first()
    .evaluate(async (cell) => {
      let element: Element = cell;
      while (element.scrollHeight - element.clientHeight < 100_000 && element.parentElement)
        element = element.parentElement;
      const gaps: number[] = [];
      let last = performance.now();
      for (let step = 0; step < 120; step += 1) {
        element.scrollTop += 400;
        await new Promise(requestAnimationFrame);
        const now = performance.now();
        gaps.push(now - last);
        last = now;
      }
      gaps.sort((a, b) => a - b);
      return { median: gaps[60] ?? 0, slow: gaps[113] ?? 0, scrolled: element.scrollTop };
    });
  console.log(`${String(rows)}: ${JSON.stringify(result)}`);
  expect(Number(rows?.replace(/\D/g, ''))).toBeGreaterThan(50_000);
  expect(result.scrolled).toBeGreaterThan(40_000);
  // 60 and 20 pictures per second.
  expect(result.median).toBeLessThan(34);
  expect(result.slow).toBeLessThan(100);
});

test('Lighthouse finds the app fast and accessible', async ({ baseURL }, info) => {
  const port = 9333;
  const context = await chromium.launchPersistentContext(info.outputPath('profile'), {
    args: [`--remote-debugging-port=${String(port)}`],
  });
  try {
    await prepare(context);
    const result = await lighthouse(
      `${String(baseURL)}/analysis/division_summary?group=extrusions`,
      { port, output: 'json', onlyCategories: ['performance', 'accessibility', 'best-practices'] },
      desktop,
    );
    const { categories, audits } = result?.lhr ?? {};
    const scores = Object.fromEntries(
      Object.values(categories ?? {}).map(({ id, score }) => [id, score]),
    );
    const times = ['first-contentful-paint', 'largest-contentful-paint', 'interactive'].map(
      (id) => `${id} ${String(audits?.[id]?.displayValue)}`,
    );
    console.log(JSON.stringify(scores), times.join(', '));
    const failed = Object.values(audits ?? {}).filter(({ score }) => score !== null && score < 0.9);
    console.log(`Below 0.9: ${failed.map(({ id }) => id).join(', ')}`);
    expect(scores.accessibility).toBe(1);
    expect(scores.performance).toBeGreaterThanOrEqual(0.9);
    expect(scores['best-practices']).toBeGreaterThanOrEqual(0.9);
  } finally {
    await context.close();
  }
});
