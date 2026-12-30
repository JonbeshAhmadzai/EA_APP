import { Copy, KeyRound, Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { LEVEL_TEXT, LEVELS, useAccount, type Level } from '../accounts/account';
import {
  addPerson,
  changePerson,
  newCode,
  people,
  removePerson,
  type Member,
} from '../accounts/people';
import { attempt, say } from '../data/messages';
import { forgetResults, useLoad } from '../data/useLoad';
import { Button } from '../ui/Button';
import { Confirm, Dialog } from '../ui/Dialog';
import { Select, TextField } from '../ui/Field';
import { ProblemNotice } from '../ui/ProblemNotice';
import { Badge, Loading } from '../ui/Status';
import { Table } from '../ui/Table';
import { Page } from './Page';
import { SectionIcon } from './SectionIcon';

const levels = Object.keys(LEVELS) as Level[];
const levelOptions = levels.map((level) => ({ value: level, label: LEVELS[level] }));

function state({ active, user_id, code_until }: Member) {
  if (!active) return <Badge look="warn">Blocked</Badge>;
  if (user_id) return <Badge look="good">Active</Badge>;
  return code_until && new Date(code_until) > new Date() ? (
    <Badge look="accent">Has a code</Badge>
  ) : (
    <Badge look="warn">Code too old</Badge>
  );
}

function AddPerson({
  open,
  onClose,
  onCode,
}: {
  open: boolean;
  onClose: () => void;
  onCode: (email: string, code: string) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [level, setLevel] = useState<Level>('analyst');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add a person"
      description="You get a code to pass on. With it, the person chooses their own password."
      onSubmit={() => {
        if (busy) return;
        setBusy(true);
        void attempt(async () => {
          onCode(email, await addPerson(email, name, level));
          setName('');
          setEmail('');
          setLevel('analyst');
        }).finally(() => {
          setBusy(false);
        });
      }}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" disabled={busy}>
            Add person
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <TextField label="Name" required maxLength={80} value={name} onChange={setName} />
        <TextField label="Email" type="email" required value={email} onChange={setEmail} />
        <Select
          label="Access level"
          value={level}
          options={levelOptions}
          onChange={(next) => {
            setLevel(next as Level);
          }}
        />
        <p className="text-sm text-muted">{LEVEL_TEXT[level]}.</p>
      </div>
    </Dialog>
  );
}

export function People() {
  const me = useAccount(({ person }) => person?.id);
  const [version, setVersion] = useState(0);
  const { data, problem, retry } = useLoad({ key: `people ${String(version)}`, load: people });
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState<{ email: string; code: string }>();
  const [asked, setAsked] = useState<{ what: 'code' | 'remove'; person: Member }>();

  const again = () => {
    forgetResults();
    setVersion((old) => old + 1);
  };
  const change = (person: Member, level: Level, active: boolean, done: string) =>
    attempt(() => changePerson(person.id, level, active), done).then(again);
  const makeCode = (person: Member) =>
    attempt(async () => {
      setCode({ email: person.email, code: await newCode(person.id) });
    }).then(again);

  return (
    <Page
      icon={<SectionIcon to="/people" />}
      title="People"
      intro="Who can use the app, and what they can do."
      actions={
        <Button
          look="primary"
          onClick={() => {
            setAdding(true);
          }}
        >
          <UserPlus aria-hidden /> Add a person
        </Button>
      }
    >
      {problem ? (
        <ProblemNotice problem={problem} onRetry={retry} />
      ) : !data ? (
        <Loading label="Loading people…" rows={4} />
      ) : (
        <Table
          caption="People"
          rows={data}
          rowKey={({ id }) => id}
          columns={[
            {
              header: 'Name',
              cell: ({ id, name }) => (
                <span className="font-medium">
                  {name} {id === me && <Badge>You</Badge>}
                </span>
              ),
            },
            { header: 'Email', cell: ({ email }) => email },
            {
              header: 'Access level',
              cell: (person) =>
                person.id === me ? (
                  LEVELS[person.level]
                ) : (
                  <select
                    aria-label={`Access level of ${person.name}`}
                    className="h-8 rounded-md border border-control bg-surface px-2"
                    value={person.level}
                    onChange={(event) => {
                      const level = event.target.value as Level;
                      void change(
                        person,
                        level,
                        person.active,
                        `${person.name} is now ${LEVELS[level]}.`,
                      );
                    }}
                  >
                    {levelOptions.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                ),
            },
            { header: 'Account', cell: state },
            {
              header: 'Actions',
              align: 'right',
              cell: (person) =>
                person.id === me ? (
                  <span className="text-muted">Another admin can change this</span>
                ) : (
                  <span className="inline-flex gap-1">
                    <Button
                      look="quiet"
                      aria-label={`${person.active ? 'Block' : 'Unblock'} ${person.name}`}
                      onClick={() => {
                        void change(
                          person,
                          person.level,
                          !person.active,
                          `${person.name} is ${person.active ? 'blocked' : 'no longer blocked'}.`,
                        );
                      }}
                    >
                      {person.active ? 'Block' : 'Unblock'}
                    </Button>
                    <Button
                      look="quiet"
                      aria-label={`New code for ${person.name}`}
                      onClick={() => {
                        // Someone who has a password loses it, so ask first.
                        if (person.user_id) setAsked({ what: 'code', person });
                        else void makeCode(person);
                      }}
                    >
                      <KeyRound aria-hidden /> New code
                    </Button>
                    <Button
                      look="quiet"
                      square
                      aria-label={`Remove ${person.name}`}
                      onClick={() => {
                        setAsked({ what: 'remove', person });
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </span>
                ),
            },
          ]}
        />
      )}
      <dl className="mt-6 grid max-w-3xl grid-cols-[6rem_1fr] gap-y-1.5">
        {levels.map((level) => (
          <div key={level} className="contents">
            <dt className="font-semibold">{LEVELS[level]}</dt>
            <dd className="text-muted">{LEVEL_TEXT[level]}.</dd>
          </div>
        ))}
      </dl>

      <AddPerson
        open={adding}
        onClose={() => {
          setAdding(false);
        }}
        onCode={(email, made) => {
          setAdding(false);
          setCode({ email, code: made });
          again();
        }}
      />
      <Dialog
        open={Boolean(code)}
        onClose={() => {
          setCode(undefined);
        }}
        title="Pass on this code"
        description={`For ${code?.email ?? ''}. It works once, for seven days, and is not shown again.`}
        actions={
          <Button
            look="primary"
            onClick={() => {
              setCode(undefined);
            }}
          >
            Done
          </Button>
        }
      >
        <div className="flex items-center justify-between gap-3 rounded-md bg-accent-soft px-4 py-3">
          <code className="font-sans text-lg font-semibold tracking-wide">{code?.code}</code>
          <Button
            onClick={() => {
              void attempt(() => navigator.clipboard.writeText(code?.code ?? ''), 'Code copied.');
            }}
          >
            <Copy aria-hidden /> Copy
          </Button>
        </div>
        <p className="mt-3 text-muted">
          On the login page, the person selects “First time here? Use your code”. Don’t send the
          code where others can read it.
        </p>
      </Dialog>
      <Confirm
        open={asked?.what === 'code'}
        onClose={() => {
          setAsked(undefined);
        }}
        title={`Make a new code for ${asked?.person.name ?? ''}?`}
        description="Their password stops working now. They choose a new one with the code."
        action="Make a new code"
        onConfirm={() => asked && makeCode(asked.person)}
      />
      <Confirm
        open={asked?.what === 'remove'}
        onClose={() => {
          setAsked(undefined);
        }}
        title={`Remove ${asked?.person.name ?? ''}?`}
        description="They can’t sign in any more. What they did stays in the activity log for up to a year."
        action="Remove person"
        onConfirm={() =>
          asked &&
          attempt(() => removePerson(asked.person.id)).then((done) => {
            if (done) say(`${asked.person.name} was removed.`);
            again();
          })
        }
      />
    </Page>
  );
}
