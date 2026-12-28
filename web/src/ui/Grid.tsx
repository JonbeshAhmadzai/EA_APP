import {
  CellStyleModule,
  ClientSideRowModelModule,
  ColumnAutoSizeModule,
  LocaleModule,
  ModuleRegistry,
  NumberFilterModule,
  TextFilterModule,
  themeQuartz,
  type ColDef,
} from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';
import { useMemo } from 'react';
import { formatAmount } from '../analysis/format';
import { monthLabel } from '../analysis/labels';
import { reporterName } from '../data/codes';
import type { ExplorerRow } from '../reports/load';

ModuleRegistry.registerModules([
  CellStyleModule,
  ClientSideRowModelModule,
  ColumnAutoSizeModule,
  LocaleModule,
  NumberFilterModule,
  TextFilterModule,
]);

const theme = themeQuartz.withParams({
  accentColor: 'var(--accent)',
  backgroundColor: 'var(--surface)',
  foregroundColor: 'var(--ink)',
  borderColor: 'var(--line)',
  headerBackgroundColor: 'var(--head)',
  headerTextColor: 'var(--ink)',
  rowHoverColor: 'var(--page)',
  fontFamily: 'inherit',
  fontSize: 14,
  headerFontWeight: 600,
  rowHeight: 32,
  headerHeight: 36,
  wrapperBorderRadius: 5,
  borderRadius: 3,
});

/** Set by us, for confidential trade. Eurostat publishes no flags for this dataset. */
const FLAGS: Record<string, string> = {
  hidden_product: 'Product hidden',
  hidden_partner: 'Partner hidden',
  'hidden_product,hidden_partner': 'Both hidden',
};

const columns: ColDef<ExplorerRow>[] = [
  {
    field: 'period',
    headerName: 'Month',
    valueFormatter: ({ value }) => monthLabel(String(value)),
  },
  { field: 'product', headerName: 'Product', filter: 'agTextColumnFilter' },
  {
    field: 'reporter',
    headerName: 'Reporter',
    filter: 'agTextColumnFilter',
    valueFormatter: ({ value }) => reporterName(String(value)),
  },
  { field: 'partner_name', headerName: 'Partner', filter: 'agTextColumnFilter' },
  {
    field: 'qty_tonnes',
    headerName: 'Tonnes',
    type: 'rightAligned',
    filter: 'agNumberColumnFilter',
    valueFormatter: ({ value }) => formatAmount(value as number | null, 'qty_tonnes'),
  },
  {
    field: 'value_eur',
    headerName: '€ thousand',
    minWidth: 150,
    type: 'rightAligned',
    filter: 'agNumberColumnFilter',
    valueFormatter: ({ value }) => formatAmount(value as number | null, 'value_eur'),
  },
  {
    field: 'flags',
    headerName: 'Flags',
    minWidth: 125,
    valueFormatter: ({ value }) => FLAGS[String(value)] ?? '',
  },
];

interface Props {
  rows: ExplorerRow[];
  /** Only needed when the rows have several reporters. */
  reporter: boolean;
}

/** Long results: only the visible rows are drawn. */
export default function Grid({ rows, reporter }: Props) {
  const shown = useMemo(
    () => columns.filter(({ field }) => reporter || field !== 'reporter'),
    [reporter],
  );
  return (
    <div className="h-[34rem]">
      <AgGridReact
        theme={theme}
        rowData={rows}
        columnDefs={shown}
        defaultColDef={{ flex: 1, minWidth: 105 }}
      />
    </div>
  );
}
