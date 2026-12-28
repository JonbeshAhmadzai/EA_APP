import { useNavigate } from '@tanstack/react-router';
import { BookmarkPlus, CloudDownload, FileDown, FileChartColumn, Play } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Measure } from '../analysis/format';
import { monthLabel } from '../analysis/labels';
import {
  countLabel,
  EXTRACTED,
  LATEST,
  loadExplorer,
  partnerName,
  partners,
  products,
  type ExplorerRow,
} from '../prototype/data';
import {
  breakdownOf,
  describe,
  EXAMPLE,
  isValid,
  sameQuery,
  toQuery,
  toSearch,
  type Query,
  type QuerySearch,
} from '../prototype/query';
import { usePrototype } from '../prototype/store';
import { Chart } from '../report/Chart';
import type { ChartSpec } from '../report/charts';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Segmented, Select, TextField } from '../ui/Field';
import { Picker } from '../ui/Picker';
import { Badge, Empty, Loading, Notice, SourceBadge } from '../ui/Status';
import { Page } from './Page';

const Grid = lazy(() => import('../ui/Grid'));

const FIRST = '2018-01';

const productOptions = products
  .filter(({ level }) => level === 'HS4' || level === 'CN8')
  .map(({ code, level, description }) => ({
    value: code,
    label: description,
    short: code,
    code,
    group: level === 'HS4' ? 'Headings (HS4)' : 'Detailed products (CN8)',
  }));
const partnerOptions = partners.map(({ code, name }) => ({ value: code, label: name, code }));
const reporterOptions = [
  { value: 'EU27_2020', label: 'EU27' },
  ...partners
    .filter((partner) => partner.is_reporter)
    .map(({ code, name }) => ({ value: code, label: name })),
];

function lines(rows: ExplorerRow[], product: string, measure: Measure): ChartSpec {
  const chosen = rows.filter((row) => row.product === product);
  const months = [...new Set(chosen.map((row) => row.period))].toSorted();
  const names = [...new Set(chosen.map((row) => row.partner))].toSorted();
  return {
    type: 'lines',
    measure,
    categories: months.map(monthLabel),
    series: names.map((name) => ({
      name,
      values: months.map(
        (month) =>
          chosen.find((row) => row.period === month && row.partner === name)?.[measure] ?? null,
      ),
    })),
  };
}

/** `search` is the query in the address. */
export default function Explorer({ search }: { search: QuerySearch }): ReactNode {
  const navigate = useNavigate();
  const { preview, setPreview, savePreset, visit, say } = usePrototype();
  const [query, setQuery] = useState(() => toQuery(search));
  const [ran, setRan] = useState(query);
  const [rows, setRows] = useState<ExplorerRow[]>();
  const [view, setView] = useState<'grid' | 'chart'>('grid');
  const [product, setProduct] = useState('76061292');
  const [measure, setMeasure] = useState<Measure>('qty_tonnes');
  const [asking, setAsking] = useState(false);
  const [source, setSource] = useState<'base' | 'pull'>('base');

  useEffect(() => {
    void loadExplorer().then(setRows);
  }, []);
  useEffect(() => {
    visit({ text: describe(ran), query: toSearch(ran) });
  }, [ran, visit]);
  const spec = useMemo(() => lines(rows ?? [], product, measure), [rows, product, measure]);

  const change = (next: Partial<Query>) => {
    setQuery((old) => ({ ...old, ...next }));
  };
  const valid = isValid(query);
  const breakdown = breakdownOf(query);
  const outside = valid && query.from < FIRST;

  const results = () => {
    if (preview === 'loading' || (preview === 'normal' && !rows))
      return <Loading label="Running your query…" rows={12} />;
    if (preview === 'error')
      return (
        <Notice
          tone="danger"
          title="Eurostat didn’t answer"
          action={
            <Button
              onClick={() => {
                setPreview('normal');
              }}
            >
              Try again
            </Button>
          }
        >
          Eurostat may be busy or under maintenance. Try again in a few minutes. Data in the shared
          base still works.
        </Notice>
      );
    if (preview === 'empty')
      return (
        <Empty title="No trade recorded">
          Eurostat has no figures for these products, countries and months. Try a longer period or
          more partners.
        </Empty>
      );
    if (!sameQuery(ran, EXAMPLE))
      return (
        <Empty
          title="The prototype has no figures for this query"
          action={
            <Button
              look="primary"
              onClick={() => {
                setQuery(EXAMPLE);
                setRan(EXAMPLE);
              }}
            >
              Back to the example
            </Button>
          }
        >
          It only knows the example. The finished app answers every query.
        </Empty>
      );
    return (
      <>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-4">
            <Segmented
              hideLabel
              label="View"
              value={view}
              options={[
                { value: 'grid', label: 'Table' },
                { value: 'chart', label: 'Chart' },
              ]}
              onChange={setView}
            />
            {view === 'chart' && (
              <>
                <Select
                  label="Product"
                  className="w-32"
                  value={product}
                  options={EXAMPLE.products.map((code) => ({ value: code, label: code }))}
                  onChange={setProduct}
                />
                <Segmented
                  label="Measure"
                  value={measure}
                  options={[
                    { value: 'qty_tonnes', label: 'Tonnes' },
                    { value: 'value_eur', label: '€ thousand' },
                  ]}
                  onChange={setMeasure}
                />
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <SourceBadge
              source={source}
              extracted={source === 'base' ? EXTRACTED : 'just now (example)'}
            />
            <Badge>{countLabel(rows?.length ?? 0)} rows</Badge>
          </div>
        </div>
        {view === 'grid' ? (
          <Suspense fallback={<Loading label="Preparing the table…" />}>
            <Grid rows={rows ?? []} />
          </Suspense>
        ) : (
          <div className="rounded-md border border-line bg-surface p-4">
            <Chart title={`${product}: EU27 imports by partner`} spec={spec} />
          </div>
        )}
      </>
    );
  };

  const files = (kind: string) => () => {
    say(`The prototype doesn’t make files. The finished app saves a ${kind} file here.`);
  };

  return (
    <Page
      title="Data explorer"
      intro="Choose products, countries and months."
      actions={
        <>
          <Button
            onClick={() => {
              savePreset({
                name: `Query of ${query.products.join(', ')}`,
                query: toSearch(query),
                text: describe(query),
              });
              say('Query saved in Presets.');
            }}
          >
            <BookmarkPlus aria-hidden /> Save as preset
          </Button>
          <Button
            onClick={() => {
              if (!breakdown) return;
              void navigate({
                to: '/analysis/$report',
                params: { report: 'cn8_breakdown' },
                search: breakdown,
              });
              if (query.partners.length)
                say('The report shows the 10 largest partners, not only the ones you chose.');
            }}
            disabled={!breakdown}
            title={breakdown ? undefined : 'A report needs products of one heading, such as 7606'}
          >
            <FileChartColumn aria-hidden /> Open as report
          </Button>
          <Button onClick={files('CSV')}>
            <FileDown aria-hidden /> CSV
          </Button>
          <Button onClick={files('Excel')}>
            <FileDown aria-hidden /> Excel
          </Button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <form
          aria-label="Query"
          className="h-fit space-y-3.5 rounded-md border border-line bg-surface p-4"
          onSubmit={(event) => {
            event.preventDefault();
            setRan(query);
            setSource('base');
          }}
        >
          <Picker
            label="Products"
            options={productOptions}
            selected={query.products}
            onChange={(selected) => {
              change({ products: selected });
            }}
          />
          <Picker
            label="Partners"
            placeholder="All partners"
            options={partnerOptions}
            selected={query.partners}
            onChange={(selected) => {
              change({ partners: selected });
            }}
          />
          <Select
            label="Reporter"
            value={query.reporter}
            options={reporterOptions}
            onChange={(reporter) => {
              change({ reporter });
            }}
          />
          <Segmented
            label="Flow"
            value={query.flow}
            options={[
              { value: 'import', label: 'Imports' },
              { value: 'export', label: 'Exports' },
            ]}
            onChange={(flow) => {
              change({ flow });
            }}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="From month"
              placeholder="2024-01"
              value={query.from}
              onChange={(from) => {
                change({ from });
              }}
            />
            <TextField
              label="To month"
              placeholder={LATEST}
              value={query.to}
              onChange={(to) => {
                change({ to });
              }}
            />
          </div>
          {!valid && (
            <p className="text-sm text-danger" role="alert">
              Choose at least one product, and write months like 2024-01.
            </p>
          )}
          {outside && (
            <Notice tone="info">
              The shared base starts in {monthLabel(FIRST)}. Extract earlier months from Eurostat.
            </Notice>
          )}
          <div className="grid gap-2 border-t border-line pt-3.5">
            <Button look="primary" type="submit" disabled={!valid || outside}>
              <Play aria-hidden /> Show data
            </Button>
            <Button
              disabled={!valid || preview === 'offline'}
              onClick={() => {
                setAsking(true);
              }}
            >
              <CloudDownload aria-hidden /> Extract from Eurostat
            </Button>
            <p className="text-xs text-muted">
              Show data uses the shared base and is instant. Extract asks Eurostat now, for the
              newest revisions or for months before 2018.
            </p>
          </div>
        </form>
        <section aria-label="Results" className="min-w-0">
          <h2 className="mb-3 text-base">{describe(ran)}</h2>
          {!sameQuery(query, ran) && (
            <div className="mb-3">
              <Notice tone="warn" title="You changed the settings">
                These results are still for the query above. Select “Show data” to update them.
              </Notice>
            </div>
          )}
          {results()}
        </section>
      </div>
      <Dialog
        open={asking}
        onClose={() => {
          setAsking(false);
        }}
        title="Extract from Eurostat"
        description="This asks Eurostat directly and saves the result in your workspace. It doesn’t change the shared base."
        actions={
          <>
            <Button
              onClick={() => {
                setAsking(false);
              }}
            >
              Cancel
            </Button>
            <Button
              look="primary"
              onClick={() => {
                setAsking(false);
                setRan(query);
                setSource('pull');
                say('This is an example: the prototype didn’t contact Eurostat.');
              }}
            >
              Extract
            </Button>
          </>
        }
      >
        <dl className="grid grid-cols-[6rem_1fr] gap-y-1">
          <dt className="text-muted">Products</dt>
          <dd>{query.products.join(', ')}</dd>
          <dt className="text-muted">Partners</dt>
          <dd>{query.partners.map(partnerName).join(', ') || 'All partners'}</dd>
          <dt className="text-muted">Reporter</dt>
          <dd>{query.reporter === 'EU27_2020' ? 'EU27' : partnerName(query.reporter)}</dd>
          <dt className="text-muted">Flow</dt>
          <dd>{query.flow === 'import' ? 'Imports' : 'Exports'}</dd>
          <dt className="text-muted">Months</dt>
          <dd>
            {query.from} to {query.to}
          </dd>
        </dl>
      </Dialog>
    </Page>
  );
}
