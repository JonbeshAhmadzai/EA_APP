/** What an admin sees and does. The database checks that it is an admin. */
import type { PostgrestError } from '@supabase/supabase-js';
import { accounts, problemWith, type Level, type Person } from './account';

export interface Member extends Person {
  active: boolean;
  /** Empty until the person has chosen a password. */
  user_id: string | null;
  code_until: string | null;
}
export interface Entry {
  id: number;
  at: string;
  email: string;
  action: string;
  detail: string;
}

export const ACTIONS: Record<string, string> = {
  signed_in: 'Signed in',
  signed_out: 'Signed out',
  got_data: 'Got data from Eurostat',
  opened_file: 'Opened a file',
  exported: 'Exported',
  account_created: 'Chose a password',
  person_added: 'Added a person',
  person_changed: 'Changed a person',
  code_made: 'Made a new code',
  person_removed: 'Removed a person',
};

export async function people(): Promise<Member[]> {
  const { data, error, status } = await (
    await accounts()
  )
    .from('people')
    .select('id, user_id, email, name, level, active, code_until')
    .order('name')
    .overrideTypes<Member[], { merge: false }>();
  if (error) throw problemWith(error, status);
  return data;
}

export const PAGE = 100;
/** The newest entries, or the ones before `before`. */
export async function entries(
  filter: { action: string; email: string },
  before?: number,
): Promise<Entry[]> {
  let query = (await accounts())
    .from('activity')
    .select('id, at, email, action, detail')
    .order('id', { ascending: false })
    .limit(PAGE);
  if (filter.action) query = query.eq('action', filter.action);
  if (filter.email) query = query.eq('email', filter.email);
  if (before !== undefined) query = query.lt('id', before);
  const { data, error, status } = await query.overrideTypes<Entry[], { merge: false }>();
  if (error) throw problemWith(error, status);
  return data;
}

async function call(name: string, values: Record<string, unknown>): Promise<string> {
  const { data, error, status } = (await (await accounts()).rpc(name, values)) as {
    data: unknown;
    error: PostgrestError | null;
    status: number;
  };
  if (error) throw problemWith(error, status);
  return typeof data === 'string' ? data : '';
}
/** Gives the code for the new person. It can't be shown again. */
export const addPerson = (email: string, name: string, level: Level) =>
  call('add_person', { new_email: email, new_name: name, new_level: level });
export const changePerson = (person: string, level: Level, active: boolean) =>
  call('change_person', { person, new_level: level, new_active: active });
export const newCode = (person: string) => call('new_code', { person });
export const removePerson = (person: string) => call('remove_person', { person });
