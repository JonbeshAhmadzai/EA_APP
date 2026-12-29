import { Link } from '@tanstack/react-router';
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { monthLabel } from '../analysis/labels';
import { FIRST, LATEST } from '../data/codes';
import { Button } from '../ui/Button';
import { Label } from '../ui/Field';
import { Mark } from '../ui/Mark';
import { Notice } from '../ui/Status';
import { Profiles } from './Profiles';

const FIELD = 'h-11 w-full rounded-md border border-control bg-surface px-3 text-ink';

/** The front page for people with an account. Accounts themselves are not connected yet. */
export function SignIn() {
  const [visible, setVisible] = useState(false);
  const [tried, setTried] = useState(false);
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
      <div className="relative hidden flex-col justify-between gap-10 overflow-hidden bg-nav p-12 text-on-nav lg:flex">
        <p className="flex items-center gap-3 text-lg font-semibold [font-stretch:112%]">
          <Mark /> Comext Aluminium Trade
        </p>
        <Profiles className="max-h-[45vh] w-full max-w-3xl" />
        <div>
          <p className="max-w-lg text-[2.25rem] leading-[1.15] font-semibold text-balance [font-stretch:112%]">
            EU aluminium trade, from Eurostat to your report
          </p>
          <p className="mt-3 max-w-md text-nav-muted">
            Imports and exports for every month from {monthLabel(FIRST)} to {monthLabel(LATEST)}, by
            product and country.
          </p>
        </div>
      </div>

      <main id="main" className="grid place-items-center bg-surface p-6">
        <div className="w-full max-w-sm">
          <Mark className="mb-6 size-10 lg:hidden" />
          <h1 className="text-2xl">Sign in</h1>
          <p className="mt-1 text-muted">Use the email address and password of your account.</p>
          <form
            className="mt-7 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setTried(true);
            }}
          >
            <div>
              <Label htmlFor="email">Email</Label>
              <input id="email" type="email" required autoComplete="username" className={FIELD} />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <input
                  id="password"
                  type={visible ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  className={`${FIELD} pr-12`}
                />
                <Button
                  look="quiet"
                  square
                  className="absolute top-1.5 right-1.5"
                  aria-label={visible ? 'Hide the password' : 'Show the password'}
                  onClick={() => {
                    setVisible(!visible);
                  }}
                >
                  {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </Button>
              </div>
            </div>
            <Button look="primary" type="submit" className="h-11 w-full">
              Sign in
            </Button>
          </form>
          <div role="status" className="mt-4">
            {tried && (
              <Notice tone="warn" title="Accounts are not connected yet">
                Nothing was sent or saved. The app opens{' '}
                <Link to="/" className="text-accent underline underline-offset-2">
                  without signing in
                </Link>{' '}
                for now.
              </Notice>
            )}
          </div>
          <p className="mt-6 border-t border-line pt-4 text-sm text-muted">
            No account, or forgot your password? Ask an admin of the app.
          </p>
        </div>
      </main>
    </div>
  );
}
