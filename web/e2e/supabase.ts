/**
 * Stands in for the Supabase project in the browser tests. The rules are the real ones: supabase/setup.sql in a real
 * Postgres. Only the web addresses around it are imitated.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import type { BrowserContext } from '@playwright/test';
import { here } from './app';

const AROUND = `
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;
`;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
type Row = Record<string, unknown>;

export class Accounts {
  private passwords = new Map<string, { id: string; password: string }>();
  /** Set to make every request fail, as without a connection. */
  down = false;
  private constructor(private db: PGlite) {}

  static async start() {
    const db = new PGlite();
    await db.exec(AROUND);
    await db.exec(readFileSync(here('../../supabase/setup.sql'), 'utf8'));
    return new Accounts(db);
  }

  /** Gives its memory back. */
  stop() {
    return this.db.close();
  }

  /** The code for the first admin, as from the SQL editor. */
  async firstAdmin(email: string, name: string) {
    const { rows } = await this.db.query<{ code: string }>(
      'select accounts.make_admin($1, $2) as code',
      [email, name],
    );
    return rows[0]?.code ?? '';
  }

  private async as(user: string, sql: string, values: unknown[]) {
    return this.db.transaction(async (tx) => {
      await tx.query("select set_config('test.user', $1, true)", [user]);
      await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
      return (await tx.query<Row>(sql, values)).rows;
    });
  }

  private session(id: string, email: string) {
    const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const user = { id, email, aud: 'authenticated', app_metadata: {}, user_metadata: {} };
    return {
      access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: id, exp: now + 3600 })}.x`,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: randomUUID(),
      user,
    };
  }

  private async answer(
    method: string,
    url: URL,
    body: Record<string, unknown>,
    user: string,
  ): Promise<[number, unknown]> {
    const path = url.pathname;
    const email = String(body.email).toLowerCase();
    if (path === '/auth/v1/signup') {
      try {
        const { rows } = await this.db.query<{ id: string }>(
          'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
          [email, body.data],
        );
        const id = rows[0]?.id ?? '';
        this.passwords.set(email, { id, password: String(body.password) });
        return [200, this.session(id, email)];
      } catch {
        return [
          500,
          { code: 500, error_code: 'unexpected_failure', msg: 'Database error saving new user' },
        ];
      }
    }
    if (path === '/auth/v1/token') {
      const known = this.passwords.get(email);
      const { rows } = await this.db.query('select from auth.users where id = $1', [
        known?.id ?? randomUUID(),
      ]);
      return known && known.password === body.password && rows.length
        ? [200, this.session(known.id, email)]
        : [400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }];
    }
    if (path === '/auth/v1/logout') return [204, undefined];
    if (path === '/auth/v1/user') {
      const entry = [...this.passwords].find(([, { id }]) => id === user);
      if (!entry) return [403, { code: 403, error_code: 'user_not_found', msg: 'Not found' }];
      if (method === 'PUT') entry[1].password = String(body.password);
      return [200, this.session(user, entry[0]).user];
    }
    try {
      const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(path)?.[1];
      if (rpc) {
        const names = Object.keys(body);
        const given = names.map((name, index) => `${name} => $${String(index + 1)}`).join(', ');
        const rows = await this.as(user, `select * from ${rpc}(${given})`, Object.values(body));
        const [first] = rows;
        if (rpc === 'me') return [200, rows];
        const value = first && Object.values(first)[0];
        return value === '' || value === undefined || value === null
          ? [204, undefined]
          : [200, value];
      }
      const table = path.slice('/rest/v1/'.length);
      const values: string[] = [];
      const wheres = [...url.searchParams].flatMap(([name, value]) => {
        const [, how, what = ''] = /^(eq|lt)\.(.*)$/.exec(value) ?? [];
        if (!how) return [];
        values.push(what);
        return [`${name} ${how === 'eq' ? '=' : '<'} $${String(values.length)}`];
      });
      const [by = 'id', way = 'asc'] = (url.searchParams.get('order') ?? '').split('.');
      const rows = await this.as(
        user,
        `select ${url.searchParams.get('select') ?? '*'} from ${table}
         ${wheres.length ? `where ${wheres.join(' and ')}` : ''}
         order by ${by} ${way} limit ${url.searchParams.get('limit') ?? 'all'}`,
        values,
      );
      return [200, rows];
    } catch (error) {
      const { code, message } = error as { code: string; message: string };
      return [code === '42501' ? 403 : 400, { code, message, details: null, hint: null }];
    }
  }

  async connect(context: BrowserContext) {
    await context.route('https://*.supabase.co/**', async (route) => {
      if (this.down) return route.abort();
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS });
      const token = (await request.headerValue('authorization'))?.split('.')[1] ?? '';
      const { sub = '' } = (
        token ? JSON.parse(Buffer.from(token, 'base64url').toString()) : {}
      ) as { sub?: string };
      const [status, json] = await this.answer(
        request.method(),
        new URL(request.url()),
        (request.postDataJSON() ?? {}) as Record<string, unknown>,
        sub,
      );
      return route.fulfill({
        status,
        headers: CORS,
        ...(json === undefined ? {} : { json }),
      });
    });
  }
}
