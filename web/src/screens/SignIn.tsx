import { Link } from '@tanstack/react-router';
import { Eye, EyeOff } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { monthLabel } from '../analysis/labels';
import { ACCOUNTS, createAccount, signIn, useAccount } from '../accounts/account';
import type { Problem } from '../data/base';
import { FIRST, LATEST } from '../data/codes';
import { problemOf } from '../data/useLoad';
import { Button } from '../ui/Button';
import { Label } from '../ui/Field';
import { Mark } from '../ui/Mark';
import { ProblemNotice } from '../ui/ProblemNotice';
import { Notice } from '../ui/Status';
import { Profiles } from './Profiles';

const FIELD = 'h-11 w-full rounded-md border border-control bg-surface px-3 text-ink';
export const SHORTEST = 10;

interface FieldProps extends Omit<ComponentProps<'input'>, 'onChange'> {
  id: string;
  label: string;
  hint?: string;
  onChange: (value: string) => void;
}
function Field({ id, label, hint, onChange, ...rest }: FieldProps) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <input
        id={id}
        required
        className={FIELD}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        {...rest}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

function PasswordField(props: FieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Field {...props} type={visible ? 'text' : 'password'} style={{ paddingRight: '3rem' }} />
      <Button
        look="quiet"
        square
        className="absolute top-6.5 right-1.5"
        aria-label={visible ? 'Hide the password' : 'Show the password'}
        onClick={() => {
          setVisible(!visible);
        }}
      >
        {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
      </Button>
    </div>
  );
}

/** Signing in, or the first time choosing a password with the code of an admin. */
function Form() {
  const reason = useAccount((account) => account.reason);
  const [first, setFirst] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [tried, setTried] = useState(false);

  const submit = () => {
    if (!ACCOUNTS) {
      setTried(true);
      return;
    }
    setProblem(undefined);
    setBusy(true);
    (first ? createAccount(email.trim(), code.trim(), password) : signIn(email.trim(), password))
      .catch((error: unknown) => {
        setProblem(problemOf(error));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <div className="w-full max-w-sm">
      <Mark className="mb-6 size-10 lg:hidden" />
      <h1 className="text-2xl">{first ? 'Choose your password' : 'Sign in'}</h1>
      <p className="mt-1 text-muted">
        {first
          ? 'With the code that an admin gave you. It works once, for seven days.'
          : 'Use the email address and password of your account.'}
      </p>
      <form
        className="mt-7 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field
          id="email"
          label="Email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={setEmail}
        />
        {first && (
          <Field
            id="code"
            label="Code"
            autoComplete="one-time-code"
            spellCheck={false}
            placeholder="XXXX-XXXX-XXXX-XXXX"
            value={code}
            onChange={setCode}
          />
        )}
        <PasswordField
          key={first ? 'new' : 'current'}
          id="password"
          label={first ? 'New password' : 'Password'}
          autoComplete={first ? 'new-password' : 'current-password'}
          {...(first && {
            minLength: SHORTEST,
            hint: `At least ${String(SHORTEST)} characters. Don’t use one from another site.`,
          })}
          value={password}
          onChange={setPassword}
        />
        <Button look="primary" type="submit" className="h-11 w-full" disabled={busy}>
          {busy ? 'One moment…' : first ? 'Create my account' : 'Sign in'}
        </Button>
      </form>
      <div className="mt-4 space-y-3 empty:hidden">
        {problem && <ProblemNotice problem={problem} />}
        {!problem && reason && <Notice tone="warn">{reason}</Notice>}
        {tried && (
          <div role="status">
            <Notice tone="warn" title="Accounts are not connected yet">
              Nothing was sent or saved. The app opens{' '}
              <Link to="/" className="text-accent underline underline-offset-2">
                without signing in
              </Link>{' '}
              for now.
            </Notice>
          </div>
        )}
      </div>
      <div className="mt-6 space-y-3 border-t border-line pt-4 text-sm text-muted">
        {ACCOUNTS && (
          <button
            type="button"
            className="font-medium text-accent underline underline-offset-2"
            onClick={() => {
              setFirst(!first);
              setPassword('');
              setProblem(undefined);
            }}
          >
            {first ? 'I already have a password' : 'First time here? Use your code'}
          </button>
        )}
        <p>No account, or forgot your password? Ask an admin of the app for a code.</p>
        {ACCOUNTS && (
          <p>
            Admins see when you sign in, get data, open a file and export. This is kept for one
            year.
          </p>
        )}
      </div>
    </div>
  );
}

/** The front page. */
export function SignIn() {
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
        <Form />
      </main>
    </div>
  );
}
