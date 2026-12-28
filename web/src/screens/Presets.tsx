import { Copy, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { reports } from '../prototype/reports';
import { usePrototype, type Preset } from '../prototype/store';
import { Button } from '../ui/Button';
import { Confirm, Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Field';
import { Empty } from '../ui/Status';
import { Table } from '../ui/Table';
import { PresetLink } from './Home';
import { Page } from './Page';

export function Presets() {
  const { preview, presets, savePreset, renamePreset, deletePreset, say } = usePrototype();
  const [deleting, setDeleting] = useState<Preset>();
  const [renaming, setRenaming] = useState<Preset>();
  const shown = preview === 'empty' ? [] : presets;
  return (
    <Page title="Presets" intro="Saved reports and queries. They open with the latest figures.">
      {shown.length ? (
        <Table
          caption="Presets"
          rows={shown}
          rowKey={(preset) => String(preset.id)}
          columns={[
            {
              header: 'Name',
              cell: (preset) => <PresetLink preset={preset} />,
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
                      savePreset({ ...preset, name: `${preset.name} (copy)` });
                      say('Preset duplicated.');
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
        onConfirm={() => {
          if (deleting) deletePreset(deleting.id);
          say('Preset deleted.');
        }}
      />
      <Dialog
        open={renaming !== undefined}
        onClose={() => {
          setRenaming(undefined);
        }}
        title="Rename preset"
        description="The settings stay the same."
        actions={
          <>
            <Button
              onClick={() => {
                setRenaming(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              look="primary"
              disabled={!renaming?.name.trim()}
              onClick={() => {
                if (renaming) renamePreset(renaming.id, renaming.name.trim());
                setRenaming(undefined);
              }}
            >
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
