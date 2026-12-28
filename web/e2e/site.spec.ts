/** What the server sends with the app: the headers in render.yaml. */
import { expect, open, test } from './app';

test('the browser may only talk to the app, the shared base and Eurostat', async ({
  page,
  outside,
}) => {
  await open(page, '/help');
  const reach = (url: string) =>
    page.evaluate(
      (url) =>
        fetch(url, { mode: 'no-cors' }).then(
          () => 'answer',
          () => 'none',
        ),
      url,
    );
  expect(await reach('https://jonbeshahmadzai.github.io/EA_APP/base/v1/manifest.json')).toBe(
    'answer',
  );
  expect(outside.refused).toEqual([]);
  expect(await reach('https://example.org/')).toBe('none');
  expect(
    await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = 'window.ran = true';
      document.head.append(script);
      return 'ran' in window;
    }),
  ).toBe(false);
  const refused = outside.refused.join('\n');
  expect(refused).toMatch(/example\.org.*connect-src/);
  expect(refused).toMatch(/inline script.*script-src/);
  outside.refused.length = 0;
});

test('every address opens the app, with the headers', async ({ request }) => {
  for (const path of ['/', '/analysis/division_summary?group=extrusions']) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain('<title>Comext Aluminium Trade</title>');
    const headers = response.headers();
    expect(headers['content-security-policy']).toContain("default-src 'none'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('no-referrer');
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
  }
});
