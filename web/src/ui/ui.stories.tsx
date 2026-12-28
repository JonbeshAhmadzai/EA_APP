import { Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from './Button';
import BaseGrid from './Grid';
import { Confirm, Dialog as Base } from './Dialog';
import { Segmented, Select, TextField } from './Field';
import { Picker } from './Picker';
import { Badge, Empty, Loading, Meter as BaseMeter, Notice, SourceBadge } from './Status';
import { Table as BaseTable } from './Table';
import { Tooltip as BaseTooltip } from './Tooltip';

export default { title: 'Components' };

const nothing = () => undefined;

export const Buttons = () => (
  <>
    <h1 className="text-lg">Buttons</h1>
    <div className="flex flex-wrap gap-2">
      <Button look="primary">Export to Excel</Button>
      <Button>Save as preset</Button>
      <Button look="quiet">Cancel</Button>
      <Button look="danger">Delete preset</Button>
      <Button>
        <Download aria-hidden /> CSV
      </Button>
      <Button square aria-label="Delete">
        <Trash2 aria-hidden />
      </Button>
      <Button look="primary" disabled>
        Not possible now
      </Button>
    </div>
  </>
);

export const Fields = () => {
  const [flow, setFlow] = useState<'import' | 'export'>('import');
  const [reporter, setReporter] = useState('EU27');
  const [name, setName] = useState('');
  return (
    <>
      <h1 className="text-lg">Fields</h1>
      <Select
        label="Reporter"
        className="w-48"
        value={reporter}
        options={['EU27', 'Germany'].map((value) => ({ value, label: value }))}
        onChange={setReporter}
      />
      <TextField
        label="Name"
        className="w-72"
        hint="You can change it later."
        placeholder="Extrusions, monthly"
        value={name}
        onChange={setName}
      />
      <Segmented
        label="Flow"
        value={flow}
        options={[
          { value: 'import', label: 'Imports' },
          { value: 'export', label: 'Exports' },
        ]}
        onChange={setFlow}
      />
    </>
  );
};

export const PickerField = () => {
  const [selected, setSelected] = useState(['TR']);
  return (
    <>
      <h1 className="text-lg">Picker</h1>
      <Picker
        label="Partners"
        className="w-64"
        options={[
          { value: 'TR', label: 'Türkiye', code: 'TR' },
          { value: 'NO', label: 'Norway', code: 'NO' },
          { value: 'CN', label: 'China', code: 'CN' },
        ]}
        selected={selected}
        onChange={setSelected}
      />
    </>
  );
};

export const Notices = () => (
  <>
    <h1 className="text-lg">Notices</h1>
    <Notice title="The shared base starts in Jan 2018">
      Extract earlier months from Eurostat.
    </Notice>
    <Notice tone="good" title="The check against known figures passed" />
    <Notice tone="warn" title="Offline: cached data">
      New figures need a connection.
    </Notice>
    <Notice
      tone="danger"
      title="The figures could not be loaded"
      action={<Button>Try again</Button>}
    >
      Check your connection and try again.
    </Notice>
  </>
);

export const Badges = () => (
  <>
    <h1 className="text-lg">Badges</h1>
    <div className="flex flex-wrap gap-3">
      <Badge>HS4</Badge>
      <Badge look="good">Passed</Badge>
      <Badge look="warn">Provisional</Badge>
    </div>
    <div className="grid justify-items-start gap-2">
      <SourceBadge source="base" extracted="28 Dec 2026" />
      <SourceBadge source="pull" extracted="28 Dec 2026" />
    </div>
  </>
);

export const EmptyAndLoading = () => (
  <>
    <h1 className="text-lg">Empty and loading</h1>
    <Empty title="No presets yet" action={<Button>Open a report</Button>}>
      Open a report, choose your settings, and save it.
    </Empty>
    <Loading label="Loading Division summary…" rows={4} />
  </>
);

export const Meter = () => (
  <>
    <h1 className="text-lg">Meter</h1>
    <div className="max-w-80 space-y-4">
      <BaseMeter label="Used in this browser" used={0.3} of={1} text="180 MB of 600 MB" />
      <BaseMeter label="Almost full" used={0.92} of={1} text="552 MB of 600 MB" />
      <BaseMeter compact label="Workspace" used={0.3} of={1} text="180 MB" />
    </div>
  </>
);

export const Table = () => (
  <>
    <h1 className="text-lg">Table</h1>
    <BaseTable
      caption="Contents"
      rows={[
        { name: 'Bauxite', files: 9 },
        { name: 'Alumina', files: 9 },
      ]}
      rowKey={(row) => row.name}
      columns={[
        { header: 'Products', cell: (row) => row.name },
        { header: 'Files', align: 'right', cell: (row) => row.files },
      ]}
    />
  </>
);

export const ResultsGrid = () => (
  <>
    <h1 className="text-lg">Results grid</h1>
    <BaseGrid
      rows={[
        { partner: 'AA', value_eur: 5_000_000, qty_tonnes: 1200, flags: null },
        { partner: 'BB', value_eur: 900, qty_tonnes: 0.2, flags: 'hidden_product' },
      ].map((row) => ({
        period: '2026-09',
        reporter: 'EU27_2020',
        partner_name: `Country ${row.partner}`,
        product: '76061292',
        hs4: '7606',
        division: 'rolled_plate',
        flow: '1',
        ...row,
      }))}
      fields={['period', 'product', 'reporter', 'partner_name', 'qty_tonnes', 'value_eur', 'flags']}
    />
  </>
);

export const Tooltip = () => (
  <>
    <h1 className="text-lg">Tooltip</h1>
    <BaseTooltip text="Copies the SQL query and its settings">
      <Button>Copy query</Button>
    </BaseTooltip>
  </>
);

export const Dialog = () => (
  <Base
    open
    onClose={nothing}
    title="Rename preset"
    description="The settings stay the same."
    actions={
      <>
        <Button>Cancel</Button>
        <Button look="primary">Rename</Button>
      </>
    }
  >
    <TextField label="Name" value="Extrusions" onChange={nothing} />
  </Base>
);

export const ConfirmDialog = () => (
  <Confirm
    open
    onClose={nothing}
    onConfirm={nothing}
    title="Delete this preset?"
    description="It can’t be brought back. The data itself is not deleted."
    action="Delete preset"
  />
);
