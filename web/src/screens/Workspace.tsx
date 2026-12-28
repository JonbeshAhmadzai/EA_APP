import { useNavigate } from '@tanstack/react-router';
import { DatabaseBackup, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { countLabel, dateLabel, sizeLabel } from '../data/codes';
import { removeWorkspace } from '../data/engine';
import { attempt } from '../data/messages';
import { forgetResults } from '../data/useLoad';
import { backUp, deletePull, restore, saveNote, useWorkspace, type Pull } from '../data/workspace';
import { save } from '../exports/files';
import { toSearch } from '../reports/query';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Dialog';
import { Badge, Empty, Loading, Meter } from '../ui/Status';
import { Table } from '../ui/Table';
import { Page } from './Page';

/** Saves while typing, half a second after the last key, and when leaving. */
function Notes({ note }: { note: string }) {
  const [text, setText] = useState(note);
  const saved = useRef(note);
  const latest = useRef(note);
  const store = () => {
    if (latest.current === saved.current) return;
    saved.current = latest.current;
    void attempt(() => saveNote(latest.current));
  };
  useEffect(() => {
    latest.current = text;
    const timer = setTimeout(store, 500);
    return () => {
      clearTimeout(timer);
    };
  }, [text]);
  useEffect(() => store, []);
  return (
    <textarea
      aria-labelledby="notes"
      rows={5}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
      }}
      placeholder="For example: check the February figure for Türkiye after the next refresh"
      className="w-full rounded-md border border-control bg-surface p-3 placeholder:text-muted"
    />
  );
}

export function Workspace() {
  const { mode, pulls, exports, note, used, quota } = useWorkspace();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<Pull>();
  const [restoring, setRestoring] = useState(false);
  const [resetting, setResetting] = useState(false);
  // A new number after a restore, so that the notes start with the restored text.
  const [restored, setRestored] = useState(0);
  const file = useRef<HTMLInputElement>(null);

  return (
    <Page
      title="Workspace"
      intro="Your own data. It is saved in this browser only, and nobody else can see it."
    >
      {!mode ? (
        <Loading label="Opening your workspace…" />
      ) : (
        <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-8">
            <section aria-labelledby="pulls">
              <h2 id="pulls" className="mb-2 text-lg">
                Data extracted from Eurostat
              </h2>
              {pulls.length ? (
                <Table
                  caption="Data extracted from Eurostat"
                  rows={pulls}
                  rowKey={(pull) => String(pull.id)}
                  columns={[
                    {
                      header: 'Name',
                      cell: (pull) => (
                        <button
                          type="button"
                          className="text-left font-medium text-accent underline underline-offset-2 hover:text-accent-hover"
                          onClick={() => {
                            void navigate({
                              to: '/explorer',
                              search: toSearch({ ...pull.query, pull: pull.id }),
                            });
                          }}
                        >
                          {pull.name}
                        </button>
                      ),
                    },
                    { header: 'Source', cell: () => <Badge look="accent">My pull</Badge> },
                    { header: 'Extracted', cell: ({ extracted }) => dateLabel(extracted) },
                    { header: 'Rows', align: 'right', cell: ({ rows }) => countLabel(rows) },
                    {
                      header: 'Action',
                      align: 'right',
                      cell: (pull) => (
                        <Button
                          look="quiet"
                          square
                          aria-label={`Delete ${pull.name}`}
                          onClick={() => {
                            setDeleting(pull);
                          }}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      ),
                    },
                  ]}
                />
              ) : (
                <Empty title="Nothing extracted yet">
                  Data that you extract from Eurostat in Data explorer is kept here.
                </Empty>
              )}
            </section>
            <section aria-labelledby="exports">
              <h2 id="exports" className="mb-2 text-lg">
                Files you exported
              </h2>
              {exports.length ? (
                <Table
                  caption="Files you exported"
                  rows={exports.slice(0, 20)}
                  rowKey={({ id }) => String(id)}
                  columns={[
                    { header: 'File', cell: ({ name }) => name },
                    { header: 'Exported', cell: ({ date }) => dateLabel(date) },
                  ]}
                />
              ) : (
                <Empty title="No files yet">
                  Excel files, CSV files and pictures that you export are listed here.
                </Empty>
              )}
            </section>
            <section aria-labelledby="notes">
              <h2 id="notes" className="mb-2 text-lg">
                Notes
              </h2>
              <Notes key={restored} note={note} />
            </section>
          </div>

          <div className="space-y-8">
            <section aria-labelledby="storage">
              <h2 id="storage" className="mb-2 text-lg">
                Storage
              </h2>
              <Meter
                label="Used in this browser"
                used={used}
                of={quota}
                text={`${sizeLabel(used)} of ${sizeLabel(quota)}`}
              />
              <p className="mt-2 text-sm text-muted">
                This includes the trade figures and the app itself, so that both work without a
                connection.
              </p>
            </section>
            <section aria-labelledby="backup">
              <h2 id="backup" className="mb-2 text-lg">
                Backup
              </h2>
              <p className="mb-3 text-muted">
                A backup is one file with everything in your workspace. Use it on another computer,
                or after clearing your browser.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  look="primary"
                  onClick={() => {
                    void attempt(async () => {
                      const { name, content } = await backUp();
                      save(name, new Blob([content], { type: 'application/octet-stream' }));
                    }, 'Backup saved in your downloads.');
                  }}
                >
                  <DatabaseBackup aria-hidden /> Back up
                </Button>
                <Button
                  onClick={() => {
                    setRestoring(true);
                  }}
                >
                  <Upload aria-hidden /> Restore a backup
                </Button>
              </div>
              <input
                ref={file}
                type="file"
                accept=".duckdb"
                aria-label="Backup file"
                className="hidden"
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  // So that the same file can be chosen again.
                  event.target.value = '';
                  if (!chosen) return;
                  void attempt(async () => {
                    await restore(new Uint8Array(await chosen.arrayBuffer()));
                    forgetResults();
                    setRestored((old) => old + 1);
                  }, 'Your workspace is restored.');
                }}
              />
            </section>
            {mode === 'broken' && (
              <section aria-labelledby="repair">
                <h2 id="repair" className="mb-2 text-lg">
                  Repair
                </h2>
                <p className="mb-3 text-muted">
                  The saved workspace could not be opened. You can start with an empty one.
                </p>
                <Button
                  onClick={() => {
                    setResetting(true);
                  }}
                >
                  <Trash2 aria-hidden /> Start with an empty workspace
                </Button>
              </section>
            )}
          </div>
        </div>
      )}
      <Confirm
        open={deleting !== undefined}
        onClose={() => {
          setDeleting(undefined);
        }}
        title="Delete this data?"
        description={`“${deleting?.name ?? ''}” is removed from your workspace. You can extract it from Eurostat again.`}
        action="Delete data"
        onConfirm={() => {
          if (!deleting) return;
          void attempt(async () => {
            await deletePull(deleting.id);
            forgetResults();
          }, 'Data deleted.');
        }}
      />
      <Confirm
        open={restoring}
        onClose={() => {
          setRestoring(false);
        }}
        title="Replace your workspace?"
        description="The backup replaces all presets, notes and extracted data that are here now. Back up first if you want to keep them."
        action="Choose a backup file"
        onConfirm={() => {
          file.current?.click();
        }}
      />
      <Confirm
        open={resetting}
        onClose={() => {
          setResetting(false);
        }}
        title="Delete the saved workspace?"
        description="Presets, notes and extracted data in this browser are deleted for good. A backup that you made before can be restored afterwards."
        action="Delete and start again"
        onConfirm={() => {
          void attempt(async () => {
            await removeWorkspace();
            window.location.reload();
          });
        }}
      />
    </Page>
  );
}
