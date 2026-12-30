import { useNavigate } from '@tanstack/react-router';
import { ChevronDown, KeyRound, LogOut, ScrollText, UsersRound } from 'lucide-react';
import { DropdownMenu as Base } from 'radix-ui';
import { useState } from 'react';
import { changePassword, LEVELS, signOut, useAccount, useRight } from '../accounts/account';
import { attempt } from '../data/messages';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Field';
import { SHORTEST } from './SignIn';

const ITEM =
  'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 outline-none data-highlighted:bg-sunken [&_svg]:size-4';

/** Who is signed in, and what belongs to their account. */
export function PersonMenu() {
  const person = useAccount((account) => account.person);
  const manages = useRight('manage');
  const navigate = useNavigate();
  const [changing, setChanging] = useState(false);
  const [password, setPassword] = useState('');
  if (!person) return null;
  const close = () => {
    setChanging(false);
    setPassword('');
  };
  return (
    <>
      <Base.Root modal={false}>
        <Base.Trigger asChild>
          <Button look="quiet" className="max-w-56">
            <span className="truncate">{person.name}</span>
            <ChevronDown aria-hidden />
          </Button>
        </Base.Trigger>
        <Base.Portal>
          <Base.Content
            align="end"
            sideOffset={6}
            className="z-50 w-64 rounded-lg border border-line bg-surface p-1.5 text-ink shadow-xl"
          >
            <div className="mb-1.5 border-b border-line px-2.5 pt-1 pb-2.5">
              <p className="truncate font-semibold">{person.email}</p>
              <p className="text-sm text-muted">{LEVELS[person.level]}</p>
            </div>
            {manages && (
              <>
                <Base.Item className={ITEM} onSelect={() => void navigate({ to: '/people' })}>
                  <UsersRound aria-hidden /> People
                </Base.Item>
                <Base.Item className={ITEM} onSelect={() => void navigate({ to: '/activity' })}>
                  <ScrollText aria-hidden /> Activity log
                </Base.Item>
              </>
            )}
            <Base.Item
              className={ITEM}
              onSelect={() => {
                setChanging(true);
              }}
            >
              <KeyRound aria-hidden /> Change password
            </Base.Item>
            <Base.Item className={ITEM} onSelect={() => void attempt(signOut)}>
              <LogOut aria-hidden /> Sign out
            </Base.Item>
          </Base.Content>
        </Base.Portal>
      </Base.Root>
      <Dialog
        open={changing}
        onClose={close}
        title="Change password"
        description="You stay signed in here. Use the new password from now on."
        onSubmit={() => {
          void attempt(() => changePassword(password), 'Password changed.').then((done) => {
            if (done) close();
          });
        }}
        actions={
          <>
            <Button onClick={close}>Cancel</Button>
            <Button look="primary" type="submit">
              Change password
            </Button>
          </>
        }
      >
        <TextField
          label="New password"
          type="password"
          required
          minLength={SHORTEST}
          autoComplete="new-password"
          hint={`At least ${String(SHORTEST)} characters.`}
          value={password}
          onChange={setPassword}
        />
      </Dialog>
    </>
  );
}
