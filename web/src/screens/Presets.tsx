import { Copy, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { attempt } from '../data/messages';
import {
  deletePreset,
  renamePreset,
  savePreset,
  useWorkspace,
  type Preset,
} from '../data/workspace';
import { reports } from '../reports/reports';
import { Button } from '../ui/Button';
import { Confirm, Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Field';
import { Empty, Loading } from '../ui/Status';
import { Table } from '../ui/Table';
import { Page } from './Page';
import { SectionIcon } from './SectionIcon';
import { PresetLink } from './PresetLink';

export function Presets() {
  const { presets, mode } = useWorkspace();
  const [deleting, setDeleting] = useState<Preset>();
  const [renaming, setRenaming] = useState<Preset>();
  return (
    <Page
      icon={<SectionIcon to="/presets" />}
      title="Presets"
      intro="Saved reports and queries. They open with the latest figures."
    >
      {!mode ? (
        <Loading label="Opening your workspace…" />
      ) : presets.length ? (
        <Table
          caption="Presets"
          rows={presets}
          rowKey={(preset) => String(preset.id)}
          columns={[
            {
              header: 'Name',
              cell: (preset) => <PresetLink preset={preset}>{preset.name}</PresetLink>,
            },
            {
              header: 'Opens',
              cell: (preset) =>
                reports.find((report) => report.id === preset.report)?.title ?? 'Data explorer',
            },
            { header: 'Settings', cell: (preset) => preset.text },
            {
              header: 'Actions',
              align: 'right',
              cell: (preset) => (
                <>
                  <Button
                    look="quiet"
                    square
                    aria-label={`Rename ${preset.name}`}
                    onClick={() => {
                      setRenaming(preset);
                    }}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    look="quiet"
                    square
                    aria-label={`Duplicate ${preset.name}`}
                    onClick={() => {
                      void attempt(
                        () => savePreset({ ...preset, name: `${preset.name} (copy)` }),
                        'Preset duplicated.',
                      );
                    }}
                  >
                    <Copy aria-hidden />
                  </Button>
                  <Button
                    look="quiet"
                    square
                    aria-label={`Delete ${preset.name}`}
                    onClick={() => {
                      setDeleting(preset);
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </>
              ),
            },
          ]}
        />
      ) : (
        <Empty title="No presets yet">
          Open a report or a query, choose your settings, and select “Save as preset”.
        </Empty>
      )}
      <Confirm
        open={deleting !== undefined}
        onClose={() => {
          setDeleting(undefined);
        }}
        title="Delete this preset?"
        description={`“${deleting?.name ?? ''}” can’t be brought back. The data itself is not deleted.`}
        action="Delete preset"
        onConfirm={() => deleting && attempt(() => deletePreset(deleting.id), 'Preset deleted.')}
      />
      <Dialog
        open={renaming !== undefined}
        onClose={() => {
          setRenaming(undefined);
        }}
        title="Rename preset"
        description="The settings stay the same."
        onSubmit={() => {
          if (renaming) void attempt(() => renamePreset(renaming.id, renaming.name.trim()));
          setRenaming(undefined);
        }}
        actions={
          <>
            <Button
              onClick={() => {
                setRenaming(undefined);
              }}
            >
              Cancel
            </Button>
            <Button look="primary" type="submit" disabled={!renaming?.name.trim()}>
              Rename
            </Button>
          </>
        }
      >
        <TextField
          label="Name"
          value={renaming?.name ?? ''}
          onChange={(name) => {
            setRenaming((old) => old && { ...old, name });
          }}
        />
      </Dialog>
    </Page>
  );
}
