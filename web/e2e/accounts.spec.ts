/** Signing in, access levels, people and the activity log: the app with accounts, and the real rules of the database. */
import type { Page } from '@playwright/test';
import {
  expect,
  expectAccessible,
  expectMessage,
  prepare,
  ready,
  test as base,
  THEMES,
  useTheme,
} from './app';
import { Accounts } from './supabase';

const test = base.extend<{ accounts: Accounts }>({
  accounts: async ({ context }, give) => {
    const accounts = await Accounts.start();
    await accounts.connect(context);
    await give(accounts);
    await context.close();
    await accounts.stop();
  },
});

test.skip(Boolean(process.env.APP_URL), 'The real site has its own accounts');
test.use({ baseURL: 'http://localhost:4174', viewport: { width: 1440, height: 900 } });

const PASSWORD = 'correct horse battery';
const password = (page: Page) => page.getByLabel(/^(New p|P)assword$/);

async function start(page: Page, email: string, code: string) {
  await page.getByRole('button', { name: 'First time here? Use your code' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Code').fill(code);
  await password(page).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create my account' }).click();
}
async function signIn(page: Page, email: string, secret = PASSWORD) {
  await page.getByLabel('Email').fill(email);
  await password(page).fill(secret);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
const sections = (page: Page) =>
  page.getByRole('navigation', { name: 'Sections' }).getByRole('link');

test('an admin adds an analyst and a viewer, and each gets what their level has', async ({
  accounts,
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);

  // Nobody sees the app without signing in, at any address.
  await page.goto('/extract');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(sections(page)).toHaveCount(0);
  await signIn(page, 'admin@example.com');
  await expect(page.getByText('The email address or the password is not right.')).toBeVisible();

  const code = await accounts.firstAdmin('admin@example.com', 'Ada Admin');
  await start(page, 'admin@example.com', '0000-0000-0000-0000');
  await expect(page.getByText('That code doesn’t work')).toBeVisible();
  await page.getByLabel('Code').fill(code);
  await page.getByRole('button', { name: 'Create my account' }).click();
  // The page that was asked for.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Get data');
  await expect(sections(page)).toHaveCount(11);

  await page.getByRole('link', { name: 'People' }).click();
  const add = async (name: string, email: string, level: string) => {
    await page.getByRole('button', { name: 'Add a person' }).click();
    await page.getByLabel('Name').fill(name);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Access level', { exact: true }).selectOption(level);
    await page.getByRole('button', { name: 'Add person' }).click();
    const made = await page.getByRole('dialog').locator('code').textContent();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('Has a code');
    return made ?? '';
  };
  const people = {
    Ana: { email: 'ana@example.com', code: await add('Ana', 'ana@example.com', 'Analyst') },
    Vic: { email: 'vic@example.com', code: await add('Vic', 'vic@example.com', 'Viewer') },
  };

  const open = async ({ email, code }: { email: string; code: string }) => {
    const context = await browser.newContext({ baseURL });
    await prepare(context);
    await accounts.connect(context);
    const other = await context.newPage();
    await other.goto('/');
    await start(other, email, code);
    await ready(other);
    return other;
  };

  const vic = await open(people.Vic);
  await expect(sections(vic)).toHaveCount(7);
  await expect(vic.getByRole('navigation', { name: 'Start here' })).toHaveCount(0);
  await vic.goto('/analysis/division_summary');
  await expect(vic.getByRole('table').first()).toBeVisible();
  await expect(vic.getByRole('button', { name: 'Export to Excel' })).toHaveCount(0);
  await expect(vic.getByRole('button', { name: /as a picture$/ })).toHaveCount(0);
  for (const path of ['/extract', '/explorer', '/analysis/file', '/people', '/activity']) {
    await vic.goto(path);
    await expect(vic.getByRole('heading', { level: 1 }), path).toHaveText(
      'Not part of your access level',
    );
  }
  await vic.context().close();

  const ana = await open(people.Ana);
  await expect(sections(ana)).toHaveCount(9);
  await ana.goto('/people');
  await expect(ana.getByRole('heading', { level: 1 })).toHaveText('Not part of your access level');
  await ana.goto('/analysis/division_summary');
  await expect(ana.getByRole('table').first()).toBeVisible();
  const download = ana.waitForEvent('download');
  await ana.getByRole('button', { name: 'Export to Excel' }).click();
  const file = (await download).suggestedFilename();

  // The log has it, with the name of the file.
  await page.getByRole('link', { name: 'Activity log' }).click();
  const log = page.getByRole('region', { name: 'Activity log' });
  await expect(log.getByRole('row', { name: /ana@example.com Exported/ })).toContainText(file);
  await page.getByLabel('What').selectOption('Added a person');
  await expect(log.getByRole('row')).toHaveCount(3);
  await page.getByLabel('Who').selectOption('Vic');
  await expect(page.getByText('Nothing here')).toBeVisible();

  // Blocked while the app is open: out the next time it starts.
  await page.getByRole('link', { name: 'People' }).click();
  await page.getByRole('button', { name: 'Block Ana' }).click();
  await expect(page.getByRole('row', { name: /Ana/ })).toContainText('Blocked');
  await ana.reload();
  await expect(ana.getByText(/Your account was blocked or removed/)).toBeVisible();
  await signIn(ana, 'ana@example.com');
  await expect(ana.getByText('You can’t sign in')).toBeVisible();

  // Forgotten password: a new code, and the old password is gone.
  await page.getByRole('button', { name: 'Unblock Ana' }).click();
  await page.getByRole('button', { name: 'New code for Ana' }).click();
  await page.getByRole('button', { name: 'Make a new code' }).click();
  const again = (await page.getByRole('dialog').locator('code').textContent()) ?? '';
  await page.getByRole('button', { name: 'Done' }).click();
  await signIn(ana, 'ana@example.com');
  await expect(ana.getByText('The email address or the password is not right.')).toBeVisible();
  await start(ana, 'ana@example.com', again);
  await expect(sections(ana)).toHaveCount(9);

  await page.getByRole('button', { name: 'Remove Ana' }).click();
  await page.getByRole('button', { name: 'Remove person' }).click();
  await expect(page.getByRole('row', { name: /Ana/ })).toHaveCount(0);
});

test('changes the password, signs out, and works without a connection', async ({
  accounts,
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/help');
  await start(
    page,
    'admin@example.com',
    await accounts.firstAdmin('admin@example.com', 'Ada Admin'),
  );
  await page.getByRole('button', { name: 'Ada Admin' }).click();
  await page.getByRole('menuitem', { name: 'Change password' }).click();
  await password(page).fill('another long password');
  await page.getByRole('dialog').getByRole('button', { name: 'Change password' }).click();
  await expectMessage(page, 'Password changed.');

  // The accounts can't be reached: someone who is signed in goes on.
  accounts.down = true;
  await page.reload();
  await expect(sections(page)).toHaveCount(11);
  await page.getByRole('link', { name: 'People' }).click();
  await expect(page.getByText('The accounts can’t be reached')).toBeVisible();

  await page.getByRole('button', { name: 'Ada Admin' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await signIn(page, 'admin@example.com', 'another long password');
  await expect(page.getByText('The accounts can’t be reached')).toBeVisible();
  accounts.down = false;
  await signIn(page, 'admin@example.com');
  await expect(page.getByText('The email address or the password is not right.')).toBeVisible();
  await signIn(page, 'admin@example.com', 'another long password');
  await expect(sections(page)).toHaveCount(11);
});

for (const theme of THEMES)
  test(`the account pages are accessible, ${theme}`, async ({ accounts, page }) => {
    test.setTimeout(90_000);
    await useTheme(page, theme);
    await page.goto('/people');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expectAccessible(page, 'sign in');
    await start(page, 'admin@example.com', 'wrong');
    await expect(page.getByText('That code doesn’t work')).toBeVisible();
    await expectAccessible(page, 'first time');
    await page.getByLabel('Code').fill(await accounts.firstAdmin('admin@example.com', 'Ada Admin'));
    await page.getByRole('button', { name: 'Create my account' }).click();
    await page.getByRole('button', { name: 'Add a person' }).click();
    await expectAccessible(page, 'add a person');
    await page.getByLabel('Name').fill('Vic');
    await page.getByLabel('Email').fill('vic@example.com');
    await page.getByRole('button', { name: 'Add person' }).click();
    await expect(page.getByRole('dialog').locator('code')).toBeVisible();
    await expectAccessible(page, 'code');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('row', { name: /Vic/ })).toBeVisible();
    await expectAccessible(page, 'people');
    if (process.env.PICTURES)
      await page.screenshot({ path: `${process.env.PICTURES}/people-${theme}.png` });
    await page.getByRole('button', { name: 'Ada Admin' }).click();
    await expectAccessible(page, 'menu of the person');
    await page.getByRole('menuitem', { name: 'Activity log' }).click();
    await expect(page.getByRole('cell', { name: 'Added a person' })).toBeVisible();
    await expectAccessible(page, 'activity log');
    if (process.env.PICTURES)
      await page.screenshot({ path: `${process.env.PICTURES}/log-${theme}.png` });
  });
