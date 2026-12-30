import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { ACTIONS, entries, PAGE, people, type Entry } from '../accounts/people';
import { attempt } from '../data/messages';
import { forgetResults, useLoadAll } from '../data/useLoad';
import { Button } from '../ui/Button';
import { Select } from '../ui/Field';
import { ProblemNotice } from '../ui/ProblemNotice';
import { Empty, Loading } from '../ui/Status';
import { Table } from '../ui/Table';
import { Page } from './Page';
import { SectionIcon } from './SectionIcon';

const TIME = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** The entries of one choice, and older ones on request. */
function Entries({ first, filter }: { first: Entry[]; filter: { action: string; email: string } }) {
  const [older, setOlder] = useState<Entry[]>([]);
  const [more, setMore] = useState(first.length === PAGE);
  const [busy, setBusy] = useState(false);
  const all = [...first, ...older];
  if (!all.length)
    return <Empty title="Nothing here">Nobody did this yet, or it is more than a year ago.</Empty>;
  return (
    <>
      <Table
        caption="Activity log"
        rows={all}
        rowKey={({ id }) => String(id)}
        columns={[
          {
            header: 'When',
            cell: ({ at }) => (
              <span className="whitespace-nowrap">{TIME.format(new Date(at))}</span>
            ),
          },
          { header: 'Who', cell: ({ email }) => email },
          {
            header: 'What',
            cell: ({ action }) => <span className="font-medium">{ACTIONS[action] ?? action}</span>,
          },
          { header: 'Details', cell: ({ detail }) => detail },
        ]}
      />
      {more && (
        <Button
          className="mt-3"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void attempt(async () => {
              const next = await entries(filter, all.at(-1)?.id);
              setOlder([...older, ...next]);
              setMore(next.length === PAGE);
            }).finally(() => {
              setBusy(false);
            });
          }}
        >
          Show older
        </Button>
      )}
    </>
  );
}

export function ActivityLog() {
  const [action, setAction] = useState('');
  const [email, setEmail] = useState('');
  const [version, setVersion] = useState(0);
  const filter = { action, email };
  const key = JSON.stringify(['activity', action, email, version]);
  const { data, problem, retry } = useLoadAll<unknown[]>([
    { key, load: () => entries(filter) },
    { key: `people of the log ${String(version)}`, load: people },
  ]);
  const [first, members] = data as [Entry[] | undefined, { email: string; name: string }[]?];
  return (
    <Page
      icon={<SectionIcon to="/activity" />}
      title="Activity log"
      intro="Who signed in, got data, opened a file, exported, or changed people, in the last year."
      actions={
        <Button
          onClick={() => {
            forgetResults();
            setVersion((old) => old + 1);
          }}
        >
          <RefreshCw aria-hidden /> Update
        </Button>
      }
    >
      <div className="mb-4 flex flex-wrap gap-4">
        <Select
          label="Who"
          className="w-64"
          value={email}
          options={[
            { value: '', label: 'Everyone' },
            ...(members ?? []).map((one) => ({ value: one.email, label: one.name })),
          ]}
          onChange={setEmail}
        />
        <Select
          label="What"
          className="w-56"
          value={action}
          options={[
            { value: '', label: 'Everything' },
            ...Object.entries(ACTIONS).map(([value, label]) => ({ value, label })),
          ]}
          onChange={setAction}
        />
      </div>
      {problem ? (
        <ProblemNotice problem={problem} onRetry={retry} />
      ) : first ? (
        <Entries key={key} first={first} filter={filter} />
      ) : (
        <Loading label="Loading the activity log…" />
      )}
      <p className="mt-4 max-w-prose text-sm text-muted">
        File names of people’s own files are not recorded. Entries about data, files and exports
        come from the person’s browser, so they inform but don’t prove.
      </p>
    </Page>
  );
}
