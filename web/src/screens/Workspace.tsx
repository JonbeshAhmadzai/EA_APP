import { DatabaseBackup, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { usePrototype, type Pull } from '../prototype/store';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Dialog';
import { Empty, Meter } from '../ui/Status';
import { Table } from '../ui/Table';
import { Page } from './Page';

export function Workspace() {
  const { preview, pulls, deletePull, note, setNote, say } = usePrototype();
  const [deleting, setDeleting] = useState<Pull>();
  const [restoring, setRestoring] = useState(false);
  const shown = preview === 'empty' ? [] : pulls;

  return (
    <Page
      title="Workspace"
      intro="Your own data. It is saved in this browser only, and nobody else can see it."
    >
      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-8">
          <section aria-labelledby="pulls">
            <h2 id="pulls" className="mb-2 text-lg">
              Data extracted from Eurostat
            </h2>
            {shown.length ? (
              <Table
                caption="Data extracted from Eurostat"
                rows={shown}
                rowKey={(pull) => String(pull.id)}
                columns={[
                  { header: 'Name', cell: (pull) => pull.name },
                  { header: 'Extracted', cell: (pull) => pull.extracted },
                  { header: 'Rows', align: 'right', cell: (pull) => pull.rows },
                  { header: 'Size', align: 'right', cell: (pull) => pull.size },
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
            <Table
              caption="Files you exported"
              rows={
                preview === 'empty'
                  ? []
                  : [{ name: 'Summary_Extrusions_EU27_Imports_2026-09.xlsx', date: '28 Dec 2026' }]
              }
              rowKey={(file) => file.name}
              columns={[
                { header: 'File', cell: (file) => file.name },
                { header: 'Exported', cell: (file) => file.date },
              ]}
            />
          </section>
          <section aria-labelledby="notes">
            <h2 id="notes" className="mb-2 text-lg">
              Notes
            </h2>
            <textarea
              aria-labelledby="notes"
              rows={5}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
              }}
              placeholder="For example: check the February figure for Türkiye after the next refresh"
              className="w-full rounded-md border border-control bg-surface p-3 placeholder:text-muted"
            />
          </section>
        </div>

        <div className="space-y-8">
          <section aria-labelledby="storage">
            <h2 id="storage" className="mb-2 text-lg">
              Storage
            </h2>
            <Meter label="Used in this browser" share={0.02} text="12 MB of 600 MB" />
          </section>
          <section aria-labelledby="backup">
            <h2 id="backup" className="mb-2 text-lg">
              Backup
            </h2>
            <p className="mb-3 text-muted">
              A backup is one file with everything in your workspace. Use it on another computer, or
              after clearing your browser.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                look="primary"
                onClick={() => {
                  say('The prototype doesn’t make files. The finished app saves your backup here.');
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
          </section>
        </div>
      </div>
      <Confirm
        open={deleting !== undefined}
        onClose={() => {
          setDeleting(undefined);
        }}
        title="Delete this data?"
        description={`“${deleting?.name ?? ''}” is removed from your workspace. You can extract it from Eurostat again.`}
        action="Delete data"
        onConfirm={() => {
          if (deleting) deletePull(deleting.id);
          say('Data deleted.');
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
          say('The prototype doesn’t restore backups. The finished app asks for the file here.');
        }}
      />
    </Page>
  );
}
