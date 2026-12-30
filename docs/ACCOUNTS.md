# Accounts, access levels and the activity log

The accounts are in a free Supabase project. The trade figures are not: they stay public, on GitHub Pages and at Eurostat.

## What a login does, and what it doesn't

It decides who can use the app, and records what they do. It does not hide the figures or the code of the app: both are public. Someone
with technical skills can read them without the app. So nothing secret belongs in the app.

The rules are in the database ([supabase/setup.sql](../supabase/setup.sql)), not in the browser. Tests check them in a real Postgres.

| | Admin | Analyst | Viewer |
|---|---|---|---|
| Reads the reports, codes and data status | yes | yes | yes |
| Gets data, uses Data explorer, analyses files, exports | yes | yes | no |
| Adds, changes, blocks and removes people | yes | no | no |
| Sees the activity log | yes | no | no |

## Setting up, once

1. In the Supabase project, open **Authentication → Sign In / Providers → Email** and switch off **Confirm email**. The free plan can't
   send those emails to people outside the project. The code of an admin takes their place.
2. Open **SQL Editor**, paste all of `supabase/setup.sql`, and select **Run**.
3. In a new query, run this with the email address and name of the first admin. Never put that address in this repository.

   ```sql
   select accounts.make_admin('you@example.com', 'Your name');
   ```

   The answer is a code. It works once, for seven days.
4. In the app, select "First time here? Use your code", and choose a password.

The address of the project and its publishable key are in `render.yaml`. Both are public. The secret keys (`sb_secret_…`, `service_role`)
and the database password are never needed, and must never be in this repository or the app.

## Every day

- **Add a person:** People → Add a person. Pass the code on. The person chooses their own password.
- **Forgotten password:** People → New code. The old password stops working at once.
- **The only admin forgot the password:** repeat step 3.
- **Someone leaves:** block them, or remove them. An app that is open notices it when it is opened again. The database refuses at once.

## Good to know

- **A free project pauses** when it is hardly used for a week. Supabase sends an email first. Then nobody can sign in until someone
  selects "Resume project" in Supabase. People who were signed in can go on.
- **The log** goes back one year. Older entries are deleted. It has the email address, the time, and what was done. Names of people's
  own files are not in it. Getting data, opening files and exporting are reported by the browser, so they inform but don't prove. Changes
  to people are recorded by the database itself. The login page tells everyone what is recorded.
- Presets, notes and extracted data stay in the browser. They belong to the computer, not to the account.
- An app that is built without the two settings has no login (`pnpm build`). `pnpm build:accounts` makes one with them.
