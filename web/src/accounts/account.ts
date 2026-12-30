/**
 * Who is signed in, and what they may do. The rules that matter are in the database (supabase/setup.sql). What the app
 * hides from a level is for clarity: the trade figures and the code of the app are public.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import { Problem } from '../data/base';

const PROJECT = import.meta.env.VITE_ACCOUNTS_URL;
const KEY = import.meta.env.VITE_ACCOUNTS_KEY;
/** Without the settings of a project, the app is open to everyone, as it was before there were accounts. */
export const ACCOUNTS = Boolean(PROJECT && KEY);

export const LEVELS = {
  admin: 'Admin',
  analyst: 'Analyst',
  viewer: 'Viewer',
} as const;
export type Level = keyof typeof LEVELS;
/** What each level may do, for people. */
export const LEVEL_TEXT: Record<Level, string> = {
  admin: 'Everything, and manages people and sees the activity log',
  analyst: 'Gets data, analyses files, reads reports and exports',
  viewer: 'Only reads the reports',
};

export interface Person {
  id: string;
  email: string;
  name: string;
  level: Level;
}

interface Account {
  status: 'checking' | 'out' | 'in';
  person?: Person | undefined;
  /** Why someone is signed out who did not ask for it. */
  reason?: string | undefined;
}
export const useAccount = create<Account>()(() => ({ status: ACCOUNTS ? 'checking' : 'in' }));

export type Right = 'work' | 'manage';
/** `work` is everything except reading reports. `manage` is people and the activity log. */
export const allows = (right: Right, level: Level | undefined) =>
  ACCOUNTS
    ? right === 'work'
      ? level === 'admin' || level === 'analyst'
      : level === 'admin'
    : right === 'work';
export const useRight = (right: Right) => useAccount(({ person }) => allows(right, person?.level));

let client: Promise<SupabaseClient> | undefined;
/** Loaded only when there are accounts. */
export const accounts = () =>
  (client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(PROJECT ?? '', KEY ?? '', {
      auth: { storageKey: 'account', detectSessionInUrl: false },
    }),
  ));

const UNREACHABLE = new Problem(
  'The accounts can’t be reached',
  'Check your connection and try again. If nobody signed in for a week or longer, an admin may have to resume the Supabase project.',
);
interface Refusal {
  message: string;
  status?: number | undefined;
  code?: string | undefined;
}
/** What went wrong, in words that help. */
export function problemWith({ message, code, ...rest }: Refusal, status = rest.status): Problem {
  if (code === 'invalid_credentials')
    return new Problem('That didn’t work', 'The email address or the password is not right.');
  if (status === 429)
    return new Problem('Too many attempts', 'Wait a few minutes, then try again.');
  if (code === 'weak_password') return new Problem('Choose another password', message);
  if (code === 'user_already_exists' || code === 'email_exists')
    return new Problem('You already have an account', 'Sign in with your password.');
  // Raised by the functions of the database.
  if (code === 'P0001') return new Problem('Not possible', message);
  if (!status || status >= 500) return UNREACHABLE;
  return new Problem('Something went wrong', message);
}

const PERSON = 'person';
function known(): Person | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(PERSON) ?? 'null') as Person | null;
    return saved && saved.level in LEVELS ? saved : undefined;
  } catch {
    return undefined;
  }
}

function enter(person: Person) {
  localStorage.setItem(PERSON, JSON.stringify(person));
  useAccount.setState({ status: 'in', person, reason: undefined });
}
function leave(reason?: string) {
  localStorage.removeItem(PERSON);
  useAccount.setState({ status: 'out', person: undefined, reason });
}

/** The person as the database knows them now, or nothing if the account was blocked or removed. */
async function ask(): Promise<Person | undefined> {
  const { data, error, status } = await (
    await accounts()
  )
    .rpc('me')
    .overrideTypes<Person[], { merge: false }>();
  if (error) throw problemWith(error, status);
  return (data as Person[] | null)?.[0];
}

const GONE = 'Your account was blocked or removed. Ask an admin of the app.';

/** When the app starts. Someone who was signed in can go on at once, also without a connection. */
export async function startAccounts() {
  if (!ACCOUNTS) return;
  const { auth } = await accounts();
  auth.onAuthStateChange((event) => {
    // Also when someone signs out in another tab, or the sign-in is too old.
    if (event === 'SIGNED_OUT' && useAccount.getState().status === 'in') leave();
  });
  const saved = known();
  if (saved) useAccount.setState({ status: 'in', person: saved });
  const { data } = await auth.getSession();
  if (!data.session) {
    // Without a connection, an old sign-in can't be renewed. That is no reason to sign out.
    if (!saved || navigator.onLine) leave();
    return;
  }
  try {
    const person = await ask();
    if (person) enter(person);
    else {
      await auth.signOut({ scope: 'local' });
      leave(GONE);
    }
  } catch (error) {
    if (!saved) leave(error instanceof Problem ? error.message : undefined);
  }
}

async function arrive() {
  const person = await ask();
  if (!person) {
    await (await accounts()).auth.signOut({ scope: 'local' });
    throw new Problem('You can’t sign in', GONE);
  }
  enter(person);
  record('signed_in');
}

export async function signIn(email: string, password: string) {
  const { auth } = await accounts();
  const { error } = await auth.signInWithPassword({ email, password });
  if (error) throw problemWith(error);
  await arrive();
}

/** The first time: someone chooses a password, with the code of an admin. */
export async function createAccount(email: string, code: string, password: string) {
  const { auth } = await accounts();
  const { data, error } = await auth.signUp({ email, password, options: { data: { code } } });
  // The database refused the new account. Supabase passes that on as 500, without the reason.
  if (error?.status === 500)
    throw new Problem(
      'That code doesn’t work',
      'Check the email address and the code. A code works once, for seven days. An admin can make a new one.',
    );
  if (error) throw problemWith(error);
  if (!data.session)
    throw new Problem(
      'Your account is made, but not open yet',
      'An admin must switch off “Confirm email” in the Supabase project, and give you a new code.',
    );
  await arrive();
}

export async function changePassword(password: string) {
  const { error } = await (await accounts()).auth.updateUser({ password });
  if (error) throw problemWith(error);
}

export async function signOut() {
  await note('signed_out', '').catch(() => undefined);
  await (await accounts()).auth.signOut({ scope: 'local' });
  leave();
}

export type Action = 'signed_in' | 'signed_out' | 'got_data' | 'opened_file' | 'exported';
async function note(what: Action, more: string) {
  await (await accounts()).rpc('note', { what, more });
}
/** Writes in the activity log. The work itself never waits for it or fails with it. */
export function record(what: Action, more = '') {
  if (ACCOUNTS && useAccount.getState().person) note(what, more).catch(() => undefined);
}
