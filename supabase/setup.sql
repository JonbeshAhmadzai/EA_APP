-- Accounts, access levels and the activity log of the app. docs/ACCOUNTS.md explains it.
-- Run it in the SQL editor of the Supabase project. It can be run again: people and the log are kept.
--
-- Everyone can read the app's publishable key, so nothing here trusts the browser: the rules are in the database.
-- What the log says about getting data, opening files and exporting comes from the browser, so it is information, not proof.

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  -- Empty until the person has chosen a password with the code.
  user_id uuid unique references auth.users (id) on delete set null,
  email text not null unique check (email = lower(trim(email)) and email like '%_@_%'),
  name text not null check (length(trim(name)) between 1 and 80),
  level text not null check (level in ('admin', 'analyst', 'viewer')),
  active boolean not null default true,
  -- Only a fingerprint of the code is kept, for seven days.
  code_hash text,
  code_until timestamptz,
  added_at timestamptz not null default now()
);

create table if not exists public.activity (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  person_id uuid references public.people (id) on delete set null,
  email text not null,
  action text not null check (action in (
    'signed_in', 'signed_out', 'got_data', 'opened_file', 'exported',
    'account_created', 'person_added', 'person_changed', 'code_made', 'person_removed'
  )),
  detail text not null default '' check (length(detail) <= 300)
);
create index if not exists activity_at on public.activity (at desc);

alter table public.people enable row level security;
alter table public.activity enable row level security;
revoke all on public.people, public.activity from public, anon, authenticated;
-- Never the fingerprints of codes. Everything is changed by the functions below, never directly.
grant select (id, user_id, email, name, level, active, code_until, added_at) on public.people to authenticated;
grant select on public.activity to authenticated;

-- Functions that only the other functions use.
create schema if not exists accounts;
revoke all on schema accounts from public, anon, authenticated;

create or replace function accounts.fingerprint(code text) returns text
language sql immutable set search_path = '' as $$
  -- However it is typed: capitals, spaces and dashes don't matter.
  select encode(sha256(convert_to(lower(regexp_replace(code, '[^a-zA-Z0-9]', '', 'g')), 'UTF8')), 'hex')
$$;

create or replace function accounts.make_code(person uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  raw text := left(gen_random_uuid()::text, 8) || left(gen_random_uuid()::text, 8);
begin
  update public.people
  set code_hash = accounts.fingerprint(raw), code_until = now() + interval '7 days'
  where id = person;
  return upper(regexp_replace(raw, '(.{4})(.{4})(.{4})(.{4})', '\1-\2-\3-\4'));
end $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.people where user_id = auth.uid() and active and level = 'admin'
  )
$$;

drop policy if exists "admins see people" on public.people;
create policy "admins see people" on public.people for select to authenticated using ((select public.is_admin()));
drop policy if exists "admins see the log" on public.activity;
create policy "admins see the log" on public.activity for select to authenticated using ((select public.is_admin()));

create or replace function accounts.log(person public.people, what text, more text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activity (person_id, email, action, detail)
  values (person.id, person.email, what, left(coalesce(more, ''), 300));
  -- The log goes back one year.
  delete from public.activity where at < now() - interval '1 year';
end $$;

-- Who is allowed to create an account: only someone whom an admin added, with the code.
create or replace function accounts.check_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select from public.people
    where email = lower(new.email) and user_id is null and active
      and code_hash = accounts.fingerprint(coalesce(new.raw_user_meta_data ->> 'code', ''))
      and code_until > now()
  ) then
    raise exception 'This email address and code do not belong together, or the code is too old.';
  end if;
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'code';
  return new;
end $$;

create or replace function accounts.link_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  person public.people;
begin
  update public.people set user_id = new.id, code_hash = null, code_until = null
  where email = lower(new.email) and user_id is null
  returning * into person;
  if person.id is null then
    raise exception 'This email address already has an account.';
  end if;
  perform accounts.log(person, 'account_created', '');
  return new;
end $$;

drop trigger if exists check_new_user on auth.users;
create trigger check_new_user before insert on auth.users
  for each row execute function accounts.check_new_user();
drop trigger if exists link_new_user on auth.users;
create trigger link_new_user after insert on auth.users
  for each row execute function accounts.link_new_user();

-- The person who is signed in. Nothing if the account was blocked or removed.
create or replace function public.me() returns table (id uuid, email text, name text, level text)
language sql stable security definer set search_path = '' as $$
  select id, email, name, level from public.people where user_id = auth.uid() and active
$$;

create or replace function public.note(what text, more text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  person public.people;
begin
  select * into person from public.people where user_id = auth.uid() and active;
  if person.id is null then raise exception 'Sign in first.'; end if;
  if what is null or what not in ('signed_in', 'signed_out', 'got_data', 'opened_file', 'exported') then
    raise exception 'The app can not note this.';
  end if;
  perform accounts.log(person, what, more);
end $$;

-- One change at a time, so that two admins can't take away each other's level at the same moment.
create or replace function accounts.admin() returns public.people
language plpgsql security definer set search_path = '' as $$
declare
  person public.people;
begin
  perform pg_advisory_xact_lock(76);
  select * into person from public.people where user_id = auth.uid() and active and level = 'admin';
  if person.id is null then raise exception 'Only an admin can do this.'; end if;
  return person;
end $$;

-- Someone else than the admin. So there is always at least one admin left.
create or replace function accounts.other(person uuid, admin uuid) returns public.people
language plpgsql security definer set search_path = '' as $$
declare
  found_person public.people;
begin
  if person = admin then raise exception 'You can not change your own account. Ask another admin.'; end if;
  select * into found_person from public.people where id = person;
  if found_person.id is null then raise exception 'This person is not in the list any more.'; end if;
  return found_person;
end $$;

create or replace function public.add_person(new_email text, new_name text, new_level text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  admin public.people := accounts.admin();
  person uuid;
begin
  if exists (select from public.people where email = lower(trim(new_email))) then
    raise exception 'This email address is already in the list.';
  end if;
  insert into public.people (email, name, level)
  values (lower(trim(new_email)), trim(new_name), new_level) returning id into person;
  perform accounts.log(admin, 'person_added', lower(trim(new_email)) || ', ' || new_level);
  return accounts.make_code(person);
end $$;

create or replace function public.change_person(person uuid, new_level text, new_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin public.people := accounts.admin();
  old public.people := accounts.other(person, admin.id);
begin
  update public.people set level = new_level, active = new_active where id = person;
  perform accounts.log(admin, 'person_changed',
    old.email || ', ' || new_level || case when new_active then '' else ', blocked' end);
end $$;

-- For a new password. The old password stops working at once.
create or replace function public.new_code(person uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  admin public.people := accounts.admin();
  old public.people := accounts.other(person, admin.id);
begin
  delete from auth.users where id = old.user_id;
  perform accounts.log(admin, 'code_made', old.email);
  return accounts.make_code(person);
end $$;

create or replace function public.remove_person(person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin public.people := accounts.admin();
  old public.people := accounts.other(person, admin.id);
begin
  delete from auth.users where id = old.user_id;
  delete from public.people where id = person;
  perform accounts.log(admin, 'person_removed', old.email);
end $$;

-- Only in the SQL editor, never from the app. Also when the only admin forgot the password.
create or replace function accounts.make_admin(admin_email text, admin_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  person public.people;
begin
  insert into public.people (email, name, level)
  values (lower(trim(admin_email)), trim(admin_name), 'admin')
  on conflict (email) do update set level = 'admin', active = true
  returning * into person;
  delete from auth.users where id = person.user_id;
  perform accounts.log(person, 'code_made', 'in the SQL editor');
  return accounts.make_code(person.id);
end $$;

revoke all on all functions in schema accounts from public, anon, authenticated;
revoke all on function public.is_admin(), public.me(), public.note(text, text),
  public.add_person(text, text, text), public.change_person(uuid, text, boolean),
  public.new_code(uuid), public.remove_person(uuid) from public, anon, authenticated;
grant execute on function public.is_admin(), public.me(), public.note(text, text),
  public.add_person(text, text, text), public.change_person(uuid, text, boolean),
  public.new_code(uuid), public.remove_person(uuid) to authenticated;
