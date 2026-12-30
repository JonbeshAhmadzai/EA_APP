import { record } from '../accounts/account';
import { useNavigate } from '@tanstack/react-router';
import {
  BookmarkPlus,
  ClipboardCopy,
  CloudDownload,
  FileChartColumn,
  FileDown,
  Play,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Measure } from '../analysis/format';
import { monthLabel } from '../analysis/labels';
import {
  levelOptions,
  countLabel,
  countryName,
  countryOptions,
  EXTRACTED,
  FIRST,
  LATEST,
  partsText,
  productText,
  reporterName,
} from '../data/codes';
import { useConnection } from '../data/connection';
import type { Problem } from '../data/base';
import { extract, tooLarge } from '../data/eurostat';
import { attempt, say } from '../data/messages';
import { problemOf, useLoad } from '../data/useLoad';
import { savePreset, useWorkspace, visit } from '../data/workspace';
import { copyText } from '../exports/copy';
import { Chart } from '../report/Chart';
import type { ChartSpec } from '../report/charts';
import {
  countRows,
  covers,
  explorerStep,
  extractedText,
  incomplete,
  loadRows,
  missingMonths,
  MOST_ROWS,
  pullsFor,
  type ExplorerRow,
} from '../reports/load';
import {
  AREAS,
  breakdownOf,
  byLevel,
  describe,
  isOutside,
  isValid,
  MEMBERS,
  partnerText,
  queryReporters,
  ROWS,
  sameQuery,
  toQuery,
  toSearch,
  type Query,
  type QuerySearch,
} from '../reports/query';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Checkbox, Segmented, Select, TextField } from '../ui/Field';
import { Picker } from '../ui/Picker';
import { ProblemNotice } from '../ui/ProblemNotice';
import { Badge, Empty, Loading, Notice, SourceBadge } from '../ui/Status';
import { Page } from './Page';
import { SectionIcon } from './SectionIcon';

const Grid = lazy(() => import('../ui/Grid'));

const partnerOptions = [
  ...Object.entries(AREAS).map(([value, label]) => ({ value, label, group: 'Trade areas' })),
  ...countryOptions.map((option) => ({ ...option, group: 'Countries' })),
];

const FIELDS = [
  'period',
  'product',
  'description',
  'partner_name',
  'qty_tonnes',
  'value_eur',
  'flags',
];

const withNames = (rows: ExplorerRow[]) =>
  rows.map((row) => ({ ...row, description: productText(row.product) ?? '' }));

/** More lines can't be told apart. */
const MOST_LINES = 7;

/** One line per partner, or per member state when there are several. */
function lines(rows: ExplorerRow[], product: string, by: 'partner' | 'reporter', measure: Measure) {
  const chosen = rows.filter((row) => row.product === product);
  const months = [...new Set(chosen.map((row) => row.period))].toSorted();
  const codes = [...new Set(chosen.map((row) => row[by]))].toSorted();
  const figures = new Map(chosen.map((row) => [`${row.period} ${row[by]}`, row[measure]]));
  const spec: ChartSpec = {
    type: 'lines',
    measure,
    categories: months.map(monthLabel),
    series: codes.slice(0, MOST_LINES).map((code) => ({
      name: by === 'partner' ? countryName(code) : reporterName(code),
      values: months.map((month) => figures.get(`${month} ${code}`) ?? null),
    })),
  };
  return { spec, all: codes.length };
}

interface ChartProps {
  rows: ExplorerRow[];
  query: Query;
}

function ResultChart({ rows, query }: ChartProps) {
  const [measure, setMeasure] = useState<Measure>('qty_tonnes');
  const products = useMemo(() => [...new Set(rows.map((row) => row.product))].toSorted(), [rows]);
  const [picked, setProduct] = useState<string>();
  const product = picked && products.includes(picked) ? picked : (products[0] ?? '');
  const partners = useMemo(() => [...new Set(rows.map((row) => row.partner))], [rows]);
  const [pickedPartner, setPartner] = useState<string>();
  const members = query.reporter === MEMBERS;
  const partner =
    pickedPartner && partners.includes(pickedPartner) ? pickedPartner : (partners[0] ?? '');
  const { spec, all } = useMemo(
    () =>
      lines(
        members ? rows.filter((row) => row.partner === partner) : rows,
        product,
        members ? 'reporter' : 'partner',
        measure,
      ),
    [rows, members, partner, product, measure],
  );
  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface p-4 shadow-xs">
      <div className="flex flex-wrap items-end gap-4">
        <Select
          label="Product"
          className="w-32"
          value={product}
          options={products.map((code) => ({ value: code, label: code }))}
          onChange={setProduct}
        />
        {members && (
          <Select
            label="Partner"
            className="w-44"
            value={partner}
            options={partners.map((code) => ({ value: code, label: countryName(code) }))}
            onChange={setPartner}
          />
        )}
        <Segmented
          label="Measure"
          value={measure}
          options={[
            { value: 'qty_tonnes', label: 'Tonnes' },
            { value: 'value_eur', label: '€ thousand' },
          ]}
          onChange={setMeasure}
        />
      </div>
      <Chart
        title={`${product}: ${members ? `member states’ ${query.flow}s, ${countryName(partner)}` : `${reporterName(query.reporter)} ${query.flow}s by partner`}`}
        spec={spec}
      />
      {all > MOST_LINES && (
        <p className="text-sm text-muted">
          The chart shows {MOST_LINES} of {all} {members ? 'member states' : 'partners'}, in the
          order of their codes. Choose fewer to decide which. For the largest partners, open report
          “Monthly trend by partner”.
        </p>
      )}
    </div>
  );
}

/** `search` is the query in the address: the results are always of that query. */
export default function Explorer({ search }: { search: QuerySearch }): ReactNode {
  const navigate = useNavigate();
  const { offline } = useConnection();
  const { mode, pulls } = useWorkspace();
  const ran = useMemo(() => toQuery(search), [search]);
  const [query, setQuery] = useState(ran);
  const [view, setView] = useState<'grid' | 'chart'>('grid');
  const [asking, setAsking] = useState(false);
  const [progress, setProgress] = useState<{ done: number; all: number }>();
  const [refused, setRefused] = useState<Problem>();
  const cancel = useRef<AbortController>(undefined);
  const [exporting, setExporting] = useState(false);
  const [descriptions, setDescriptions] = useState(true);

  const valid = isValid(ran);
  const own = ran.pull === undefined ? undefined : pulls.find(({ id }) => id === ran.pull);
  // Months outside the shared base come from the workspace. So wait until it is open.
  const needsWorkspace = ran.pull !== undefined || (valid && isOutside(ran));
  const waiting = needsWorkspace && !mode;
  const missing = valid && ran.pull === undefined && mode ? missingMonths(ran, pulls) : [];
  const lost = ran.pull !== undefined && mode !== undefined && !own;
  const partly = own !== undefined && valid && !covers(own, ran);
  const used = needsWorkspace && mode && valid ? pullsFor(ran, pulls) : [];
  const warning = valid ? incomplete(ran, used) : undefined;
  const { data, problem, retry } = useLoad(
    !valid || waiting || missing.length || lost || partly
      ? undefined
      : {
          key: JSON.stringify(['explorer', explorerStep(ran), used.map(({ id }) => id)]),
          load: async () => {
            const count = await countRows(ran);
            return { count, rows: count > MOST_ROWS ? [] : withNames(await loadRows(ran)) };
          },
        },
  );

  const text = describe(ran);
  useEffect(() => {
    if (mode && valid) void attempt(() => visit({ text, query: toSearch(ran) }));
    // The text describes the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, mode === undefined]);
  // Leaving the page stops asking Eurostat.
  useEffect(
    () => () => {
      cancel.current?.abort();
    },
    [],
  );

  const change = (next: Partial<Query>) => {
    setQuery((old) => ({ ...old, ...next }));
  };
  const show = (next: Query) => {
    setRefused(undefined);
    void navigate({ to: '/explorer', search: toSearch(next) });
  };

  const formValid = isValid(query);
  const outside = formValid && isOutside(query);
  const uncovered = outside && mode ? missingMonths(query, pulls) : [];
  const breakdown = breakdownOf(byLevel(query));
  const parts = partsText(byLevel(ran).products);

  const run = () => {
    setAsking(false);
    setRefused(undefined);
    const controller = new AbortController();
    cancel.current = controller;
    const asked = { ...byLevel(query), pull: undefined };
    extract(asked, controller.signal, (done, all) => {
      setProgress({ done, all });
    })
      .then(
        (pull) => {
          record('got_data', describe(asked));
          say('Saved in your workspace.');
          show({ ...asked, pull });
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setRefused(problemOf(error));
        },
      )
      .finally(() => {
        setProgress(undefined);
      });
  };

  const results = () => {
    if (progress)
      return (
        <div>
          <Loading
            label={`Asking Eurostat: ${String(progress.done)} of ${String(progress.all)} parts received…`}
            rows={8}
          />
          <Button
            className="mt-3"
            // Then it is being saved.
            disabled={progress.done === progress.all}
            onClick={() => {
              cancel.current?.abort();
              say('Stopped. Nothing was saved.');
            }}
          >
            Stop
          </Button>
        </div>
      );
    if (refused) return <ProblemNotice problem={refused} onRetry={run} />;
    if (!valid)
      return (
        <Empty title="Choose products and months">
          Then select “Show data”. Write months like 2024-01.
        </Empty>
      );
    if (lost)
      return (
        <Empty title="This extracted data is not in your workspace">
          It was deleted, or extracted in another browser. Select “Show data” for the shared base,
          or extract it again.
        </Empty>
      );
    if (partly)
      return (
        <Empty title="This extracted data doesn’t have all of this">
          It has “{own.name}”. Select “Show data” for the shared base, or extract the rest.
        </Empty>
      );
    if (missing.length)
      return (
        <Empty title="Some of these months are not in the app">
          The shared base has {monthLabel(FIRST)} to {monthLabel(LATEST)}. Select “Extract from
          Eurostat” to get{' '}
          {missing.length === 1
            ? monthLabel(missing[0] ?? '')
            : `${monthLabel(missing[0] ?? '')} to ${monthLabel(missing.at(-1) ?? '')}`}
          .
        </Empty>
      );
    if (problem) return <ProblemNotice problem={problem} onRetry={retry} />;
    if (!data) return <Loading label="Running your query…" rows={12} />;
    if (!data.count)
      return (
        <Empty title="No trade recorded">
          Eurostat has no figures for these products, countries and months. Try a longer period or
          more partners.
        </Empty>
      );
    if (data.count > MOST_ROWS)
      return (
        <Empty title={`That is ${countLabel(data.count)} rows`}>
          The app shows up to {countLabel(MOST_ROWS)}. Choose fewer products, partners or months, or
          one row for each chosen product.
        </Empty>
      );
    return (
      <>
        {warning && (
          <div className="mb-3">
            <Notice tone="warn" title="Incomplete months">
              {warning}
            </Notice>
          </div>
        )}
        {parts && (
          <div className="mb-3">
            <Notice title="Only a part of these codes">
              The app has {parts}. For all of it, use Get data.
            </Notice>
          </div>
        )}
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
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
          <div className="flex flex-wrap items-center gap-3">
            {ran.pull === undefined && <SourceBadge source="base" extracted={EXTRACTED} />}
            {used.length > 0 && <SourceBadge source="pull" extracted={extractedText(used)} />}
            <Badge>{countLabel(data.count)} rows</Badge>
          </div>
        </div>
        {view === 'grid' ? (
          <Suspense fallback={<Loading label="Preparing the table…" />}>
            <Grid
              rows={data.rows}
              fields={(ran.reporter === MEMBERS ? [...FIELDS, 'reporter'] : FIELDS).filter(
                (field) =>
                  (descriptions || field !== 'description') &&
                  // Only confidential trade has flags.
                  (field !== 'flags' || data.rows.some(({ flags }) => flags)),
              )}
            />
          </Suspense>
        ) : (
          <ResultChart rows={data.rows} query={ran} />
        )}
      </>
    );
  };

  const hasRows = Boolean(data?.rows.length) && !progress && !refused;
  const download = (kind: 'csv' | 'xlsx') => () => {
    if (!data) return;
    setExporting(true);
    void attempt(async () => {
      const { exportQuery } = await import('../exports/report');
      say(
        `Saved ${await exportQuery(ran, data.rows, used, kind, descriptions)} in your downloads.`,
      );
    }).finally(() => {
      setExporting(false);
    });
  };

  return (
    <Page
      icon={<SectionIcon to="/explorer" />}
      title="Data explorer"
      intro="Choose products, countries and months."
      actions={
        <>
          <Button
            disabled={!valid}
            onClick={() => {
              void attempt(
                () =>
                  navigator.clipboard.writeText(
                    copyText(text, [explorerStep(ran)], used.length > 0),
                  ),
                'Copied: the SQL query, with these settings and the addresses of the data.',
              );
            }}
          >
            <ClipboardCopy aria-hidden /> Copy query
          </Button>
          <Button
            disabled={!formValid}
            onClick={() => {
              void attempt(
                () =>
                  savePreset({
                    name: `Query of ${query.products.length > 4 ? `${String(query.products.length)} products` : query.products.join(', ')}`,
                    query: toSearch({
                      ...query,
                      pull: sameQuery(query, ran) ? ran.pull : undefined,
                    }),
                    text: describe(query),
                  }),
                'Query saved in Presets.',
              );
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
                search: breakdown.choice,
              });
              if (breakdown.wider.length)
                say(
                  `The report is wider than your query. It shows ${breakdown.wider.join(', and ')}.`,
                );
            }}
            disabled={!breakdown}
            title={
              breakdown
                ? undefined
                : 'A report needs one reporter, and products of one heading, such as 7606'
            }
          >
            <FileChartColumn aria-hidden /> Open as report
          </Button>
          <Button onClick={download('csv')} disabled={!hasRows || exporting}>
            <FileDown aria-hidden /> CSV
          </Button>
          <Button onClick={download('xlsx')} disabled={!hasRows || exporting}>
            <FileDown aria-hidden /> {exporting ? 'Making the file…' : 'Excel'}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <form
          aria-label="Query"
          className="h-fit space-y-3.5 rounded-lg border border-line bg-surface p-4 shadow-xs"
          onSubmit={(event) => {
            event.preventDefault();
            show({ ...query, pull: undefined });
          }}
        >
          <Picker
            label="Products"
            options={levelOptions}
            selected={query.products}
            onChange={(selected) => {
              change({ products: selected });
            }}
          />
          <Segmented
            label="Product level"
            value={query.rows}
            options={ROWS}
            onChange={(rows) => {
              change({ rows });
            }}
          />
          <p className="-mt-2 text-xs text-muted">
            {query.rows === 'chosen'
              ? 'One row for each product that you chose.'
              : query.rows === 'detail'
                ? 'One row for each CN8 code of your products.'
                : `One row for each whole ${query.rows} code that your products belong to.`}
          </p>
          <Checkbox
            label="With product descriptions"
            checked={descriptions}
            onChange={setDescriptions}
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
            options={queryReporters}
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
                change({ from: from.trim() });
              }}
            />
            <TextField
              label="To month"
              placeholder={LATEST}
              value={query.to}
              onChange={(to) => {
                change({ to: to.trim() });
              }}
            />
          </div>
          {!formValid && (
            <p className="text-sm text-danger" role="alert">
              Choose at least one product, and write months like 2024-01, the earlier one first.
            </p>
          )}
          {outside && (
            <Notice tone="info">
              The shared base has {monthLabel(FIRST)} to {monthLabel(LATEST)}.{' '}
              {uncovered.length
                ? 'Extract the other months from Eurostat.'
                : 'The other months come from your own extracts.'}
            </Notice>
          )}
          <div className="grid gap-2 border-t border-line pt-3.5">
            <Button look="primary" type="submit" disabled={!formValid || uncovered.length > 0}>
              <Play aria-hidden /> Show data
            </Button>
            <Button
              disabled={
                !formValid || offline || !mode || query.reporter === MEMBERS || Boolean(progress)
              }
              onClick={() => {
                if (tooLarge(byLevel(query)))
                  say('That is too much for one extract. Choose fewer products or months.');
                else setAsking(true);
              }}
            >
              <CloudDownload aria-hidden /> Extract from Eurostat
            </Button>
            <p className="text-xs text-muted">
              {query.reporter === MEMBERS
                ? 'To extract from Eurostat, choose one reporter.'
                : `Show data uses the shared base. Extract asks Eurostat now, for the newest revisions or for months before ${monthLabel(FIRST)}.`}
            </p>
          </div>
        </form>
        <section aria-label="Results" className="min-w-0">
          <h2 className="mb-3 text-base">{text}</h2>
          {!sameQuery(query, ran) && !progress && (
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
            <Button look="primary" onClick={run}>
              Extract
            </Button>
          </>
        }
      >
        <dl className="grid grid-cols-[6rem_1fr] gap-y-1">
          <dt className="text-muted">Products</dt>
          <dd>{byLevel(query).products.join(', ')}</dd>
          <dt className="text-muted">Partners</dt>
          <dd>{query.partners.map(partnerText).join(', ') || 'All partners'}</dd>
          <dt className="text-muted">Reporter</dt>
          <dd>{reporterName(query.reporter)}</dd>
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
