import { Link } from '@tanstack/react-router';
import { ArrowRight, CloudDownload, FileUp } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useRight } from '../accounts/account';
import { formatAmount, formatChange, type Measure } from '../analysis/format';
import { labels, monthLabel } from '../analysis/labels';
import type { Row } from '../analysis/queries';
import { divisionName, LATEST } from '../data/codes';
import { useLast, useLoadAll } from '../data/useLoad';
import { useWorkspace } from '../data/workspace';
import { blocksOf } from '../reports/blocks';
import { run, stepsOf } from '../reports/load';
import { defaultsOf, reports, SUMMARY_BLOCKS } from '../reports/reports';
import { Chart } from '../report/Chart';
import { unit } from '../report/charts';
import { cx } from '../ui/cx';
import { Segmented } from '../ui/Field';
import { ProblemNotice } from '../ui/ProblemNotice';
import { Loading } from '../ui/Status';
import { WIDTH } from './Page';
import { PresetLink } from './PresetLink';
import { ReportCards } from './ReportCards';

/** The product groups with a tile, and their colour. */
const TILES = [
  { id: 'primary', edge: 'border-t-brand-lavender', bar: 'bg-brand-lavender' },
  { id: 'extrusions', edge: 'border-t-brand-blue', bar: 'bg-brand-blue' },
  { id: 'rolled_plate', edge: 'border-t-brand-fuchsia', bar: 'bg-brand-fuchsia' },
  { id: 'scrap', edge: 'border-t-brand-green', bar: 'bg-brand-green' },
];

/** The main way to use the app. */
const STEPS = [
  {
    to: '/extract',
    icon: CloudDownload,
    title: '1. Get data',
    text: 'Live from Eurostat, by HS2, HS4, HS6 or CN8, as Excel or CSV',
  },
  {
    to: '/analysis/file',
    icon: FileUp,
    title: '2. Analyse your file',
    text: 'Plug it in: shares, growth, top partners, country focus and more',
  },
] as const;

const header = labels(LATEST);
const amount = (row: Row | undefined, column: string) => {
  const value = row?.[column];
  return typeof value === 'number' ? value : null;
};
const totalOf = (rows: Row[] | undefined) => rows?.find((row) => row.kind === 'total');

function Panel({ title, action, children }: Record<'action' | 'children', ReactNode> & Titled) {
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col rounded-lg border border-line bg-surface shadow-xs"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line px-4 py-2.5">
        <h2 className="text-lg">{title}</h2>
        {action}
      </div>
      <div className="flex-1 p-4">{children}</div>
    </section>
  );
}
interface Titled {
  title: string;
}

interface TileProps {
  look: (typeof TILES)[number];
  total: Row | undefined;
  measure: Measure;
  chosen: boolean;
  onChoose: () => void;
}

/** The figures of one product group so far this year, next to the same months a year earlier. */
function Tile({ look, total, measure, chosen, onChoose }: TileProps) {
  const now = amount(total, 'ytd_current');
  const before = amount(total, 'ytd_prior');
  const longest = Math.max(now ?? 0, before ?? 0, 1);
  // eslint-disable-next-line app/no-figures -- the length of a bar, next to its figure
  const length = (value: number | null) => `${String(((value ?? 0) / longest) * 100)}%`;
  const line = (label: string, value: number | null, fill: string) => (
    <span className="grid grid-cols-[2.25rem_1fr] items-center gap-2 text-xs text-muted">
      {label}
      <span className={cx('h-2 rounded-r-sm', fill)} style={{ width: length(value) }} />
    </span>
  );
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onChoose}
      className={cx(
        'rounded-lg border border-t-4 border-line bg-surface px-4 pt-3 pb-3.5 text-left shadow-xs hover:shadow-md',
        'aria-pressed:ring-2 aria-pressed:ring-accent',
        look.edge,
      )}
    >
      <span className="font-semibold">{divisionName(look.id)}</span>
      <span className="mt-1 flex items-baseline justify-between gap-2">
        <span>
          <span className="text-2xl font-semibold tracking-tight">
            {formatAmount(now, measure)}
          </span>{' '}
          <span className="text-sm text-muted">{unit(measure)}</span>
        </span>
        <span className="font-semibold">{formatChange(amount(total, 'pct_ytd'))}</span>
      </span>
      <span className="mt-2.5 block space-y-1" aria-hidden>
        {line(header.ytd_current.slice(-4), now, look.bar)}
        {line(header.ytd_prior.slice(-4), before, 'bg-brand-grey')}
      </span>
    </button>
  );
}

interface GroupsProps {
  rows: Record<string, Row[] | undefined>;
  measure: Measure;
  chosen: string;
  onChoose: (id: string) => void;
}

function Groups({ rows, measure, chosen, onChoose }: GroupsProps) {
  const figure = 'px-4 py-1.5 text-right';
  return (
    <table className="-mx-4 -my-4 w-[calc(100%+2rem)]">
      <caption className="sr-only">Product groups, {unit(measure)}</caption>
      <thead>
        <tr className="border-b border-line bg-head text-sm">
          <th scope="col" className="px-4 py-2 text-left font-semibold">
            {unit(measure) === 'tonnes' ? 'Tonnes' : unit(measure)}
          </th>
          <th scope="col" className="px-4 py-2 text-right font-semibold">
            {header.ytd_prior}
          </th>
          <th scope="col" className="px-4 py-2 text-right font-semibold">
            {header.ytd_current}
          </th>
          <th scope="col" className="px-4 py-2 text-right font-semibold">
            Change
          </th>
        </tr>
      </thead>
      <tbody>
        {SUMMARY_BLOCKS.map((id) => {
          const total = totalOf(rows[id]);
          const figures = [
            formatAmount(amount(total, 'ytd_prior'), measure),
            formatAmount(amount(total, 'ytd_current'), measure),
            formatChange(amount(total, 'pct_ytd')),
          ];
          return (
            <tr
              key={id}
              className={cx(
                'border-b border-line last:border-0',
                id === chosen ? 'bg-accent-soft' : 'hover:bg-page',
              )}
            >
              <th scope="row" className="p-0 text-left font-normal">
                <button
                  type="button"
                  aria-pressed={id === chosen}
                  onClick={() => {
                    onChoose(id);
                  }}
                  className={cx(
                    'w-full border-l-4 py-2 pr-2 pl-3 text-left focus-visible:-outline-offset-2',
                    id === chosen ? 'border-accent font-semibold' : 'border-transparent',
                  )}
                >
                  {divisionName(id)}
                </button>
              </th>
              {rows[id] ? (
                figures.map((text, index) => (
                  <td key={index} className={cx(figure, index === 1 && 'font-medium')}>
                    {text}
                  </td>
                ))
              ) : (
                <td colSpan={3} className={cx(figure, 'text-muted')}>
                  Loading…
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const reportOf = (letter: string) => {
  const report = reports.find((one) => one.letter === letter);
  if (!report) throw new Error(`There is no report ${letter}`);
  return report;
};
const SUMMARY = reportOf('A');
const TREND = reportOf('B');

export default function Home() {
  const { presets, recent } = useWorkspace();
  const works = useRight('work');
  const [flow, setFlow] = useState<'import' | 'export'>('import');
  const [measure, setMeasure] = useState<Measure>('qty_tonnes');
  const [chosen, setChosen] = useState('extrusions');
  const want = { flow, measure };
  const steps = [
    ...stepsOf(SUMMARY, { ...defaultsOf('A'), ...want }),
    ...stepsOf(TREND, { ...defaultsOf('B'), ...want }),
  ];
  const { data, problem, retry } = useLoadAll(
    steps.map((step) => ({ key: JSON.stringify([step, []]), load: () => run(step) })),
  );
  const complete = data.every((rows) => rows !== undefined);
  const now = { data, ...want };
  // While other figures load, the page keeps the old ones with their own unit.
  const before = useLast(`${flow} ${measure}`, now, complete);
  const loaded = (complete ? undefined : before) ?? now;
  const summaries = Object.fromEntries(SUMMARY_BLOCKS.map((id, index) => [id, loaded.data[index]]));
  const rows = summaries[chosen];
  const trendRows = loaded.data[SUMMARY_BLOCKS.length];
  const { flow: shownFlow, measure: shownMeasure } = loaded;

  const settings = { flow: shownFlow, measure: shownMeasure };
  const [group] =
    (rows && blocksOf(SUMMARY, chosen, rows, { ...defaultsOf('A'), ...settings }, false)) ?? [];
  const [trend] =
    (trendRows &&
      blocksOf(TREND, 'trend', trendRows, { ...defaultsOf('B'), ...settings }, false)) ??
    [];

  const link = 'text-sm font-medium text-accent underline underline-offset-2';
  return (
    <>
      {/* The tiles start inside the band. */}
      <div className="bg-nav pt-6 pb-20 text-on-nav">
        <div className={WIDTH}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl leading-tight">
                EU aluminium trade, up to {monthLabel(LATEST)}
              </h1>
              <p className="mt-1 text-nav-muted">
                {shownFlow === 'export' ? 'Exports to' : 'Imports from'} countries outside the EU,{' '}
                {header.ytd_current} compared with {header.ytd_prior}.
              </p>
            </div>
            <div className="flex gap-3">
              <Segmented
                hideLabel
                label="Flow"
                value={flow}
                options={[
                  { value: 'import', label: 'Imports' },
                  { value: 'export', label: 'Exports' },
                ]}
                onChange={setFlow}
              />
              <Segmented
                hideLabel
                label="Measure"
                value={measure}
                options={[
                  { value: 'qty_tonnes', label: 'Tonnes' },
                  { value: 'value_eur', label: '€ thousand' },
                ]}
                onChange={setMeasure}
              />
            </div>
          </div>

          {works && (
            <nav aria-label="Start here" className="mt-5 grid gap-4 md:grid-cols-2">
              {STEPS.map(({ to, icon: Icon, title, text }) => (
                <Link
                  key={to}
                  to={to}
                  className="group flex items-center gap-4 rounded-lg bg-nav-hover px-4 py-3 hover:bg-nav-current focus-visible:outline-on-nav"
                >
                  <Icon className="size-6 shrink-0" aria-hidden />
                  <span className="flex-1">
                    <span className="block text-lg font-semibold">{title}</span>
                    <span className="block text-sm">{text}</span>
                  </span>
                  <ArrowRight
                    className="size-5 shrink-0 transition-transform group-hover:translate-x-1"
                    aria-hidden
                  />
                </Link>
              ))}
            </nav>
          )}
        </div>
      </div>

      <div className={cx(WIDTH, '-mt-14 space-y-6 pb-8')}>
        {problem && <ProblemNotice problem={problem} onRetry={retry} />}
        {!TILES.every(({ id }) => summaries[id]) ? (
          !problem && <Loading label="Loading the latest figures…" rows={12} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              {TILES.map((look) => (
                <Tile
                  key={look.id}
                  look={look}
                  total={totalOf(summaries[look.id])}
                  measure={shownMeasure}
                  chosen={chosen === look.id}
                  onChoose={() => {
                    setChosen(look.id);
                  }}
                />
              ))}
            </div>
            <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
              <Panel
                title="Product groups"
                action={<span className="text-sm text-muted">Select one to see its partners</span>}
              >
                <Groups
                  rows={summaries}
                  measure={shownMeasure}
                  chosen={chosen}
                  onChoose={setChosen}
                />
              </Panel>
              <Panel
                title={group?.chart?.title ?? divisionName(chosen)}
                action={
                  <Link
                    to="/analysis/$report"
                    params={{ report: 'division_summary' }}
                    search={settings}
                    hash={chosen}
                    className={link}
                  >
                    All figures
                  </Link>
                }
              >
                {group?.chart ? (
                  <Chart bare title={group.chart.title} spec={group.chart.spec} />
                ) : group ? (
                  <p className="text-muted">No trade with these countries was recorded.</p>
                ) : (
                  <Loading label={`Loading ${divisionName(chosen)}…`} />
                )}
              </Panel>
            </div>
          </>
        )}

        <section aria-labelledby="reports">
          <h2 id="reports" className="mb-3 text-lg">
            What do you want to know?
          </h2>
          <ReportCards />
        </section>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {trend?.chart && (
            <Panel
              title="Extrusions by month"
              action={
                <Link
                  to="/analysis/$report"
                  params={{ report: 'monthly_trend' }}
                  search={settings}
                  className={link}
                >
                  All months
                </Link>
              }
            >
              <Chart bare title={trend.chart.title} spec={trend.chart.spec} />
            </Panel>
          )}
          <Panel title="Your presets" action={null}>
            {presets.length ? (
              <ul className="space-y-3">
                {presets.slice(0, 5).map((preset) => (
                  <li key={preset.id}>
                    <PresetLink preset={preset}>{preset.name}</PresetLink>
                    <p className="text-sm text-muted">{preset.text}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">Save a report or a query as a preset to find it here.</p>
            )}
            {recent.length > 0 && (
              <>
                <h3 className="mt-5 mb-2 border-t border-line pt-4">Opened recently</h3>
                <ul className="space-y-2">
                  {recent.map((one) => (
                    <li key={one.text}>
                      <PresetLink preset={one}>{one.text}</PresetLink>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
