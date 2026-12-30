/** The rules of supabase/setup.sql, in a real Postgres. Only the parts of Supabase that it uses are imitated. */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';

const SETUP = readFileSync('../supabase/setup.sql', 'utf8');
const SUPABASE = `
  create role anon; create role authenticated; create role supabase_auth_admin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon, supabase_auth_admin;
  grant insert on auth.users to supabase_auth_admin;
  grant select on auth.users to supabase_auth_admin;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;
let db: PGlite;

/** Asks as someone who uses the app: a person, or without signing in. */
async function as(user: string | null, sql: string, values: unknown[] = []) {
  await db.query("select set_config('test.user', $1, false)", [user ?? '']);
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}`);
  try {
    return (await db.query<Record<string, unknown>>(sql, values)).rows;
  } finally {
    await db.exec('reset role');
  }
}
/** What Supabase does when someone chooses a password. */
async function signUp(email: string, code: string) {
  await db.exec('set role supabase_auth_admin');
  try {
    const { rows } = await db.query<{ id: string; raw_user_meta_data: unknown }>(
      'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning *',
      [email, { code }],
    );
    expect(rows[0]?.raw_user_meta_data).toEqual({});
    return rows[0]?.id ?? '';
  } finally {
    await db.exec('reset role');
  }
}
const value = (rows: Record<string, unknown>[]) => String(Object.values(rows[0] ?? {})[0]);
const add = async (admin: string, email: string, level: string) =>
  value(await as(admin, 'select add_person($1, $2, $3)', [email, 'Someone', level]));
const idOf = async (email: string) =>
  value(
    (await db.query<Record<string, unknown>>('select id from people where email = $1', [email]))
      .rows,
  );

let admin: string;
let clean: PGlite;
beforeAll(async () => {
  db = clean = new PGlite();
  await db.exec(SUPABASE);
  await db.exec(SETUP);
  const { rows } = await db.query<Record<string, unknown>>(
    "select accounts.make_admin('Admin@Example.com', 'First admin')",
  );
  admin = await signUp('admin@example.com', value(rows));
}, 30_000);
beforeEach(async () => {
  db = (await clean.clone()) as PGlite;
});
afterEach(() => db.close());
afterAll(() => clean.close());

it('gives an account only to someone with the code of an admin, once', async () => {
  const code = await add(admin, ' Ana@Example.com ', 'analyst');
  expect(code).toMatch(/^([0-9A-F]{4}-){3}[0-9A-F]{4}$/);
  await expect(signUp('ana@example.com', '')).rejects.toThrow(/do not belong together/);
  await expect(signUp('ana@example.com', '0000-0000-0000-0000')).rejects.toThrow();
  await expect(signUp('stranger@example.com', code)).rejects.toThrow();
  const ana = await signUp('ana@example.com', code.toLowerCase().replaceAll('-', ' '));
  expect(await as(ana, 'select email, level from me()')).toEqual([
    { email: 'ana@example.com', level: 'analyst' },
  ]);
  await expect(signUp('ana@example.com', code)).rejects.toThrow();
});

it('refuses a code after seven days', async () => {
  const code = await add(admin, 'ana@example.com', 'viewer');
  await db.exec(
    "update people set code_until = now() - interval '1 second' where level = 'viewer'",
  );
  await expect(signUp('ana@example.com', code)).rejects.toThrow();
});

it('shows people and the log to admins only, and codes to nobody', async () => {
  const ana = await signUp('ana@example.com', await add(admin, 'ana@example.com', 'analyst'));
  expect(await as(admin, 'select email from people')).toHaveLength(2);
  expect(await as(admin, 'select action from activity order by id')).toEqual(
    ['code_made', 'account_created', 'person_added', 'account_created'].map((action) => ({
      action,
    })),
  );
  expect(await as(ana, 'select email from people')).toEqual([]);
  expect(await as(ana, 'select * from activity')).toEqual([]);
  await expect(as(admin, 'select code_hash from people')).rejects.toThrow(/permission denied/);
  for (const table of ['people', 'activity'])
    await expect(as(null, `select * from ${table}`)).rejects.toThrow(/permission denied/);
});

it('lets nobody change anything around the functions', async () => {
  const ana = await signUp('ana@example.com', await add(admin, 'ana@example.com', 'analyst'));
  for (const person of [admin, ana, null])
    for (const sql of [
      "update people set level = 'admin'",
      'delete from activity',
      'delete from people',
      "insert into people (email, name, level) values ('x@example.com', 'X', 'admin')",
      "insert into activity (email, action) values ('x@example.com', 'exported')",
      "select accounts.make_admin('x@example.com', 'X')",
      'select accounts.make_code(gen_random_uuid())',
    ])
      await expect(as(person, sql), sql).rejects.toThrow(/permission denied/);
});

it('lets only admins manage people', async () => {
  const ana = await signUp('ana@example.com', await add(admin, 'ana@example.com', 'analyst'));
  const id = await idOf('admin@example.com');
  const all: [string, unknown[]][] = [
    ["select add_person('x@example.com', 'X', 'admin')", []],
    ["select change_person($1, 'viewer', true)", [id]],
    ['select new_code($1)', [id]],
    ['select remove_person($1)', [id]],
  ];
  for (const [sql, values] of all) {
    await expect(as(ana, sql, values), sql).rejects.toThrow(/Only an admin/);
    await expect(as(null, sql, values), sql).rejects.toThrow(/permission denied/);
    // Signed in at Supabase, but not a person of the app.
    await expect(as(crypto.randomUUID(), sql, values), sql).rejects.toThrow(/Only an admin/);
  }
  for (const [sql, values] of all.slice(1))
    await expect(as(admin, sql, values), sql).rejects.toThrow(/your own account/);
});

it('blocks, unblocks and removes a person', async () => {
  const ana = await signUp('ana@example.com', await add(admin, 'ana@example.com', 'admin'));
  const id = await idOf('ana@example.com');
  await as(admin, "select change_person($1, 'admin', false)", [id]);
  expect(await as(ana, 'select * from me()')).toEqual([]);
  expect(await as(ana, 'select email from people')).toEqual([]);
  await expect(as(ana, "select note('exported')")).rejects.toThrow(/Sign in first/);
  await expect(as(ana, "select add_person('x@example.com', 'X', 'viewer')")).rejects.toThrow();
  await as(admin, "select change_person($1, 'viewer', true)", [id]);
  expect(await as(ana, 'select level from me()')).toEqual([{ level: 'viewer' }]);
  await as(admin, 'select remove_person($1)', [id]);
  expect(await as(ana, 'select * from me()')).toEqual([]);
  // The log keeps what happened.
  expect(
    await as(admin, "select action, detail from activity where action like 'person_%' order by id"),
  ).toEqual([
    { action: 'person_added', detail: 'ana@example.com, admin' },
    { action: 'person_changed', detail: 'ana@example.com, admin, blocked' },
    { action: 'person_changed', detail: 'ana@example.com, viewer' },
    { action: 'person_removed', detail: 'ana@example.com' },
  ]);
});

it('gives a new code for a forgotten password, and the old account stops', async () => {
  const ana = await signUp('ana@example.com', await add(admin, 'ana@example.com', 'analyst'));
  const code = value(await as(admin, 'select new_code($1)', [await idOf('ana@example.com')]));
  expect(await as(ana, 'select * from me()')).toEqual([]);
  const again = await signUp('ana@example.com', code);
  expect(again).not.toBe(ana);
  expect(await as(again, 'select level from me()')).toEqual([{ level: 'analyst' }]);
});

it('notes what people do, for one year', async () => {
  const ana = await signUp('ana@example.com', await add(admin, 'ana@example.com', 'analyst'));
  await db.exec("update activity set at = now() - interval '13 months' where action = 'code_made'");
  await as(ana, 'select note($1, $2)', ['got_data', 'x'.repeat(500)]);
  const rows = await as(
    admin,
    'select action, email, length(detail) as size from activity order by id desc',
  );
  expect(rows[0]).toEqual({ action: 'got_data', email: 'ana@example.com', size: 300 });
  expect(rows.map(({ action }) => action)).not.toContain('code_made');
  await expect(as(ana, "select note('person_removed', 'admin')")).rejects.toThrow(/can not note/);
  await expect(as(null, "select note('exported')")).rejects.toThrow(/permission denied/);
});

it('can be run again, and keeps everything', async () => {
  await add(admin, 'ana@example.com', 'analyst');
  await db.exec(SETUP);
  expect(await as(admin, 'select email from people')).toHaveLength(2);
  await expect(add(admin, 'ANA@example.com', 'viewer')).rejects.toThrow(/already in the list/);
  await expect(add(admin, 'not an address', 'viewer')).rejects.toThrow();
  await expect(add(admin, 'x@example.com', 'owner')).rejects.toThrow();
});
