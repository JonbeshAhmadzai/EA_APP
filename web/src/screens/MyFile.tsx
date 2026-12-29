import { Link } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  ChartColumn,
  ChartLine,
  ChartPie,
  Euro,
  FileChartColumn,
  FileDown,
  FileUp,
  Flag,
  ImageDown,
  Layers,
  MapPin,
  Package,
  Table2,
  TrendingUp,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { monthLabel } from '../analysis/labels';
import { countLabel } from '../data/codes';
import { attempt, say } from '../data/messages';
import { problemOf, useLoad } from '../data/useLoad';
import type { Problem } from '../data/base';
import {
  analyses,
  analysisOf,
  comparesReporters,
  hasMembers,
  kindsOf,
  LEVEL_NAMES,
  losesTrade,
  obstacle,
  optionsFor,
  periodsOf,
  withPartner,
  type Analysis,
  type AnalysisId,
  type By,
  type Options,
  type Show,
  type Side,
} from '../own/analyses';
import { run } from '../own/build';
import { isComplete, QUANTITY_UNITS, VALUE_UNITS, type Field, type Mapping } from '../own/columns';
import { analyse, chooseColumns, closeFile, readColumns, useOwn, type Opened } from '../own/file';
import type { Profile } from '../own/profile';
import type { ReportBlock } from '../report/build';
import { Chart } from '../report/Chart';
import { ReportTable } from '../report/ReportTable';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Checkbox, Segmented, Select } from '../ui/Field';
import { Picker } from '../ui/Picker';
import { ProblemNotice } from '../ui/ProblemNotice';
import { Empty, Loading, Notice } from '../ui/Status';
import { FileDrop } from './FileDrop';
import { Page } from './Page';
import { SectionIcon } from './SectionIcon';

const ICONS: Record<AnalysisId, typeof Flag> = {
  overview: FileChartColumn,
  partners: ChartColumn,
  products: Package,
  reporters: MapPin,
  share: ChartPie,
  growth: TrendingUp,
  country: Flag,
  trend: ChartLine,
  price: Euro,
  balance: ArrowLeftRight,
  pivot: Table2,
  concentration: Layers,
};

const FIELD_NAMES: { field: Field; label: string }[] = [
  { field: 'period', label: 'Month' },
  { field: 'partner', label: 'Partner country' },
  { field: 'product', label: 'Product code' },
  { field: 'value', label: 'Value' },
  { field: 'quantity', label: 'Quantity' },
  { field: 'flow', label: 'Import or export' },
  { field: 'reporter', label: 'Reporter (optional)' },
  { field: 'description', label: 'Description (optional)' },
];

/** What "1,234" is with this decimal sign: "1.234" or "1234". */
const readWith = (sign: string, figure: string) =>
  figure.includes(sign)
    ? figure.replace(',', '.').replace(/\.?0+$/, '')
    : figure.replace(/[.,]/, '');

/** Which column is which, when the app can't tell. */
function Columns({ opened }: { opened: Opened }) {
  const [mapping, setMapping] = useState<Mapping>(opened.mapping);
  const [problem, setProblem] = useState<Problem>();
  const [reading, setReading] = useState(false);
  const long = mapping.columns.indicator !== undefined;
  const choose = (field: Field, column: string) => {
    setMapping((old) => ({ ...old, columns: { ...old.columns, [field]: column || undefined } }));
  };
  const shown = opened.headers.slice(0, 12);
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        setProblem(undefined);
        setReading(true);
        readColumns(mapping)
          .catch((error: unknown) => {
            setProblem(problemOf(error));
          })
          .finally(() => {
            setReading(false);
          });
      }}
    >
      <Notice title="Which column is which?">
        Check what the app found in {opened.name}, and choose the rest.
        {opened.unclear && (
          <>
            {' '}
            <strong>
              The figure “{opened.unclear[0]}” can mean two things. Say which sign the file uses for
              decimals, because a mistake would be a factor of 1,000.
            </strong>
          </>
        )}
      </Notice>
      {problem && <ProblemNotice problem={problem} />}
      <div className="grid gap-4 rounded-md border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
        {FIELD_NAMES.filter(
          ({ field }) => !long || (field !== 'value' && field !== 'quantity'),
        ).map(({ field, label }) => (
          <Select
            key={field}
            label={label}
            value={mapping.columns[field] ?? ''}
            options={[
              { value: '', label: 'Not in the file' },
              ...opened.headers.map((header) => ({ value: header, label: header })),
            ]}
            onChange={(column) => {
              choose(field, column);
            }}
          />
        ))}
        {mapping.columns.value && (
          <Select
            label="The value is in"
            value={mapping.valueUnit}
            options={VALUE_UNITS}
            onChange={(valueUnit) => {
              setMapping({ ...mapping, valueUnit });
            }}
          />
        )}
        {mapping.columns.quantity && (
          <Select
            label="The quantity is in"
            value={mapping.quantityUnit}
            options={QUANTITY_UNITS}
            onChange={(quantityUnit) => {
              setMapping({ ...mapping, quantityUnit });
            }}
          />
        )}
        {opened.unclear && (
          <Select
            label="Decimal sign"
            value={mapping.unclear}
            options={[
              { value: '', label: 'Choose…' },
              ...[
                { value: '.', name: 'Dot' },
                { value: ',', name: 'Comma' },
              ].map(({ value, name }) => ({
                value,
                label: `${name}: ${(opened.unclear ?? []).map((figure) => `${figure} is ${readWith(value, figure)}`).join(', ')}`,
              })),
            ]}
            onChange={(unclear) => {
              setMapping({ ...mapping, unclear: unclear as Mapping['unclear'] });
            }}
          />
        )}
        {!mapping.columns.flow && (
          <Select
            label="All rows are"
            value={mapping.flow}
            options={[
              { value: '1', label: 'Imports' },
              { value: '2', label: 'Exports' },
            ]}
            onChange={(flow) => {
              setMapping({ ...mapping, flow });
            }}
          />
        )}
      </div>
      <Button
        look="primary"
        type="submit"
        disabled={!isComplete(mapping) || (Boolean(opened.unclear) && !mapping.unclear) || reading}
      >
        {reading ? 'Reading…' : 'Make the report'}
      </Button>
      <div
        className="overflow-x-auto rounded-md border border-line bg-surface"
        role="region"
        aria-label="First rows of the file"
        tabIndex={0}
      >
        <table className="w-full text-sm">
          <caption className="sr-only">First rows of the file</caption>
          <thead>
            <tr className="border-b border-control bg-head">
              {shown.map((header) => (
                <th key={header} scope="col" className="px-3 py-2 text-left font-medium">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {opened.sample.map((row, index) => (
              <tr key={index} className="border-b border-line last:border-0">
                {shown.map((header) => (
                  <td key={header} className="max-w-60 truncate px-3 py-1.5">
                    {String(row[header] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </form>
  );
}

const several = (count: number, one: string, many: string) =>
  `${countLabel(count)} ${count === 1 ? one : many}`;

const shareText = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1 });
const listed = (names: string[], most: number) =>
  names.length > most
    ? `${names.slice(0, most).join(', ')} and ${String(names.slice(most).length)} more`
    : names.join(', ');

/** What the person must know about the file before trusting the figures. */
function remarks(profile: Profile, options: Options, opened: Opened): string[] {
  const level = LEVEL_NAMES[options.level] ?? '';
  const here = profile.levels.find((one) => one.level === options.level);
  const lost = profile.notSplit.find((one) => one.level === options.level);
  const gapText = ({ flow, who, when, count }: Profile['gaps'][number]) => {
    const what = [flow && (flow === '2' ? 'exports' : 'imports'), who && `of ${who}`]
      .filter(Boolean)
      .join(' ')
      .replace('of partners', 'with partners');
    return `${what && `${what}: `}${count > 4 ? `${String(count)} ${profile.yearly ? 'years' : 'months'}, such as ${when.split(', ')[0] ?? ''}` : when}`;
  };
  return [
    ...(opened.otherSheets.length
      ? [
          `Only the sheet “${opened.sheet}” is read. The file also has ${listed(opened.otherSheets, 4)}. To use them together, put their rows in one sheet.`,
        ]
      : []),
    ...(here && lost
      ? [
          `${losesTrade(here) ? shareText.format(here.lost) : 'A small part'} of the trade in your file isn’t split into ${level} codes (${listed(lost.codes.split(', '), 5)}), so it is left out here. Choose a shorter level to have all of it.`,
        ]
      : []),
    ...(here?.addedUp
      ? [
          `The ${level} figures are added up from the longer codes in your file. Codes that aren’t in the file are missing in them.`,
        ]
      : []),
    ...(profile.gaps.length
      ? [
          `The file has no rows for ${listed(profile.gaps.map(gapText), 4)}. Totals, changes and balances with these ${profile.yearly ? 'years' : 'months'} are too low if there was trade.`,
        ]
      : []),
    ...(profile.unknown.length
      ? [
          `These partners aren’t known to the app, so each counts as a country: ${listed(profile.unknown, 5)}. If one is a total, the figures count twice: choose the partners yourself.`,
        ]
      : []),
    ...(profile.unknownReporters.length
      ? [
          `These reporters aren’t known to the app, so each counts as a country: ${listed(profile.unknownReporters, 5)}. If one is a total, choose a reporter yourself.`,
        ]
      : []),
    ...profile.leftOut.map(({ what, rows, example }) =>
      what === 'whole year'
        ? `${several(rows, 'row is', 'rows are')} for a whole year. They are left out, because the file also has months.`
        : what === 'other unit'
          ? `${several(rows, 'row has', 'rows have')} other units, such as pieces. They are left out.`
          : `${several(rows, 'row was', 'rows were')} left out, because the ${what} can’t be read, for example “${example}”.`,
    ),
    ...(profile.repeated
      ? [`${several(profile.repeated, 'row is', 'rows are')} in the file twice. They count once.`]
      : []),
    ...(profile.different
      ? [
          `For ${several(profile.different, 'month, partner and product', 'combinations of month, partner and product')}, the file has different figures. They are added up. If some are older versions, remove those.`,
        ]
      : []),
  ];
}

interface OptionsProps {
  analysis: Analysis;
  options: Options;
  profile: Profile;
  change: (next: Partial<Options>) => void;
}

const SIDE_NAMES: { value: Side; label: string }[] = [
  { value: 'partner', label: 'Partners' },
  { value: 'product', label: 'Products' },
  { value: 'reporter', label: 'Reporters' },
  { value: 'period', label: 'Periods' },
  { value: 'flow', label: 'Imports and exports' },
];

function OptionsForm({ analysis, options, profile, change }: OptionsProps) {
  const has = (option: Analysis['options'][number]) => analysis.options.includes(option);
  const periods = periodsOf(profile, options.kind).map(({ first, label }) => ({
    value: first,
    label,
  }));
  const single = profile.partners.filter(({ isTotal }) => !isTotal);
  return (
    <form
      aria-label="Options"
      className="space-y-3.5 rounded-md border border-line bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <Segmented
        label="Product level"
        value={options.level}
        options={profile.levels.map(({ level }) => ({
          value: level,
          label: LEVEL_NAMES[level] ?? level,
        }))}
        onChange={(level) => {
          change({ level, products: [] });
        }}
      />
      <Checkbox
        label="With product descriptions"
        checked={options.descriptions}
        onChange={(descriptions) => {
          change({ descriptions });
        }}
      />
      {has('partner') && (
        <Picker
          single
          label="Country"
          options={single.map(({ code, name }) => ({ value: code, label: name, code }))}
          selected={[options.partner]}
          onChange={([partner]) => {
            change({ partner });
          }}
        />
      )}
      {has('by') && (
        <Select
          label="Compare"
          value={options.by}
          options={[
            { value: 'partner', label: 'Partners' },
            { value: 'product', label: 'Products' },
            ...(hasMembers(profile) ? [{ value: 'reporter', label: 'Reporters' }] : []),
          ]}
          onChange={(by) => {
            change({ by: by as By });
          }}
        />
      )}
      {has('pivot') && (
        <>
          <Select
            label="In the rows"
            value={options.rows}
            options={SIDE_NAMES}
            onChange={(rows) => {
              change({ rows: rows as Side });
            }}
          />
          <Select
            label="In the columns"
            value={options.columns}
            options={SIDE_NAMES.filter(({ value }) => value !== options.rows)}
            onChange={(columns) => {
              change({ columns: columns as Side });
            }}
          />
          <Select
            label="Show"
            value={options.show}
            options={[
              { value: 'amount', label: 'Amounts' },
              { value: 'share_row', label: '% of each row' },
              { value: 'share_column', label: '% of each column' },
              { value: 'share_all', label: '% of the total' },
            ]}
            onChange={(show) => {
              change({ show: show as Show });
            }}
          />
        </>
      )}
      {has('measure') && profile.hasValue && profile.hasQuantity && (
        <Segmented
          label="Measure"
          value={options.measure}
          options={[
            { value: 'qty_tonnes', label: 'Tonnes' },
            { value: 'value_eur', label: '€ thousand' },
          ]}
          onChange={(measure) => {
            change({ measure });
          }}
        />
      )}
      {has('flow') && profile.flows.length > 1 && (
        <Segmented
          label="Flow"
          value={options.flow}
          options={[
            { value: '1', label: 'Imports' },
            { value: '2', label: 'Exports' },
          ]}
          onChange={(flow) => {
            change({ flow });
          }}
        />
      )}
      <Select
        label="Periods"
        value={options.kind}
        options={kindsOf(profile)}
        onChange={(kind) => {
          change({ kind: kind as Options['kind'], first: undefined, last: undefined });
        }}
      />
      <div
        className={cx(
          'grid gap-3',
          // Their names are too long to stand side by side.
          options.kind !== 'ytd' && options.kind !== 'rolling' && 'grid-cols-2',
        )}
      >
        <Select
          label="From"
          value={options.first}
          options={periods.filter(({ value }) => value <= options.last)}
          onChange={(first) => {
            change({ first });
          }}
        />
        <Select
          label="To"
          value={options.last}
          options={periods}
          onChange={(last) => {
            change({ last, first: options.first > last ? last : options.first });
          }}
        />
      </div>
      {has('top') && (
        <Select
          label="Show the largest"
          value={String(options.top)}
          options={[5, 10, 15, 20, 50].map((top) => ({
            value: String(top),
            label: `Top ${String(top)}`,
          }))}
          onChange={(top) => {
            change({ top: Number(top) });
          }}
        />
      )}
      {has('partners') && profile.partners.length > 1 && (
        <Picker
          label="Only these partners"
          placeholder="All countries"
          options={[
            ...single.map(({ code, name }) => ({
              value: code,
              label: name,
              code,
              group: 'Countries',
            })),
            ...profile.partners
              .filter(({ isTotal }) => isTotal)
              .map(({ code, name }) => ({ value: code, label: name, code, group: 'Totals' })),
          ]}
          selected={options.partners}
          onChange={(partners) => {
            change({ partners: withPartner(profile, options.partners, partners) });
          }}
        />
      )}
      {analysis.id !== 'country' && (
        <Picker
          label="Only these products"
          placeholder="All products"
          options={profile.products
            .filter(({ level }) => level === options.level)
            .map(({ code, name }) => ({ value: code, label: name || code, code, short: code }))}
          selected={options.products}
          onChange={(products) => {
            change({ products });
          }}
        />
      )}
      {has('reporter') &&
        profile.reporters.length > 1 &&
        !comparesReporters(analysis.id, options, profile) && (
          <Select
            label="Reporter"
            value={options.reporter}
            options={[
              ...profile.reporters.map(({ code, name }) => ({ value: code, label: name })),
              ...(hasMembers(profile)
                ? [{ value: 'members', label: 'All EU countries added up' }]
                : []),
            ]}
            onChange={(reporter) => {
              change({ reporter });
            }}
          />
        )}
    </form>
  );
}

function Block({ block, title, file }: { block: ReportBlock; title: string; file: string }) {
  const { chart } = block;
  return (
    <section aria-labelledby={block.id} className="space-y-3">
      <h2 id={block.id} className="text-lg">
        {block.title}
      </h2>
      {block.findings.length > 0 && (
        <ul className="space-y-1 border-l-4 border-accent pl-3">
          {block.findings.map(({ text }) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      <div className={cx('grid gap-4', chart && '2xl:grid-cols-2')}>
        {chart && (
          <Chart
            title={chart.title}
            spec={chart.spec}
            action={(drawn) => (
              <Button
                look="quiet"
                square
                aria-label={`Save the chart of ${block.title} as a picture`}
                title="Save as a picture"
                onClick={() => {
                  void attempt(async () => {
                    const { saveChart } = await import('../own/export');
                    await saveChart([title, block.title], chart.title, drawn, file);
                  }, 'Picture saved in your downloads.');
                }}
              >
                <ImageDown aria-hidden />
              </Button>
            )}
          />
        )}
        <div className="min-w-0 space-y-3">
          {block.tables.map((table) => (
            <ReportTable key={table.caption} {...table} />
          ))}
        </div>
      </div>
    </section>
  );
}

/** Choices that stay when another analysis is chosen. */
const SHARED = new Set<keyof Options>([
  'level',
  'flow',
  'reporter',
  'measure',
  'descriptions',
  'top',
  'partners',
  'products',
]);

function Analyse({
  opened,
  profile,
  version,
}: {
  opened: Opened;
  profile: Profile;
  version: number;
}) {
  const [id, setId] = useState<AnalysisId>('overview');
  const [shared, setShared] = useState<Partial<Options>>({});
  const [own, setOwn] = useState<Partial<Record<AnalysisId, Partial<Options>>>>({});
  const [exporting, setExporting] = useState(false);
  const analysis = analysisOf(id);
  const options = optionsFor(analysis, profile, { ...shared, ...own[id] });
  const change = (next: Partial<Options>) => {
    const entries = Object.entries(next) as [keyof Options, never][];
    const part = (isShared: boolean) =>
      Object.fromEntries(entries.filter(([key]) => SHARED.has(key) === isShared));
    setShared((old) => ({ ...old, ...part(true) }));
    setOwn((old) => ({ ...old, [id]: { ...old[id], ...part(false) } }));
  };
  const labelOf = (first: string) =>
    periodsOf(profile, options.kind).find((period) => period.first === first)?.label ?? first;
  const { data, problem, retry } = useLoad({
    key: JSON.stringify(['own', version, id, options]),
    load: () =>
      run(
        id,
        options,
        {
          flows: profile.flows,
          countries: !obstacle('concentration', profile),
          comparable: !obstacle('growth', profile),
        },
        labelOf,
        analyse,
      ),
  });
  const notes = remarks(profile, options, opened);
  const filtered = [
    ...(options.partners.length && analysis.options.includes('partners')
      ? ['the partners that you chose']
      : []),
    ...(options.products.length && id !== 'country' ? ['the products that you chose'] : []),
  ];
  // With few countries in the file, "the total" is easily taken for all trade.
  const countries = profile.partners.filter(({ isTotal }) => !isTotal).length;
  const [area] = profile.areas;
  const only =
    countries < 30
      ? several(countries, 'partner', 'partners')
      : profile.areas.length === 1
        ? `partners ${area === 'intra_eu' ? 'in' : 'outside'} the EU only`
        : '';
  const isPart = countries > 0 && only !== '';
  const nameOf = (list: { code: string; name: string }[], code: string) =>
    list.find((one) => one.code === code)?.name ?? code;
  const settings: [string, string][] = [
    ['Product level', LEVEL_NAMES[options.level] ?? ''],
    ...(analysis.options.includes('flow')
      ? [['Flow', options.flow === '2' ? 'Exports' : 'Imports'] as [string, string]]
      : []),
    [
      'Reporter',
      options.reporter === 'members'
        ? 'All EU countries in the file, added up'
        : nameOf(profile.reporters, options.reporter),
    ],
    ...(id === 'country'
      ? [['Country', nameOf(profile.partners, options.partner)] as [string, string]]
      : [
          [
            'Partners',
            options.partners.map((code) => nameOf(profile.partners, code)).join(', ') ||
              'All countries in the file',
          ] as [string, string],
          ['Products', options.products.join(', ') || 'All in the file'] as [string, string],
        ]),
    ['Periods', `${labelOf(options.first)} to ${labelOf(options.last)}`],
    ['Unit', options.measure === 'value_eur' ? '€ thousand' : 'tonnes'],
    ...(isPart
      ? [
          [
            'Note',
            `The file has ${only}. Totals, shares and places are of what is in the file, not of all trade.`,
          ] as [string, string],
        ]
      : []),
    ...notes.map((note): [string, string] => ['Note', note]),
  ];

  return (
    <Page
      title={opened.name}
      intro={`${several(profile.rows, 'row', 'rows')}, ${profile.yearly ? `${profile.first.slice(0, 4)} to ${profile.last.slice(0, 4)}` : `${monthLabel(profile.first)} to ${monthLabel(profile.last)}`}. The file is only open in this tab, and not stored.`}
      actions={
        <>
          <Button onClick={chooseColumns}>
            <Table2 aria-hidden /> Columns
          </Button>
          <Button onClick={closeFile}>
            <FileUp aria-hidden /> Another file
          </Button>
          <Button
            look="primary"
            disabled={!data?.length || exporting}
            onClick={() => {
              if (!data) return;
              setExporting(true);
              void attempt(async () => {
                const { saveAnalysis } = await import('../own/export');
                const name = await saveAnalysis(
                  analysis.title,
                  data,
                  options.measure,
                  settings,
                  opened.name,
                );
                say(`Saved ${name} in your downloads.`);
              }).finally(() => {
                setExporting(false);
              });
            }}
          >
            <FileDown aria-hidden /> {exporting ? 'Making the file…' : 'Export to Excel'}
          </Button>
        </>
      }
    >
      <fieldset className="mb-6">
        <legend className="mb-2 text-lg font-semibold">What kind of analysis?</legend>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
          {analyses.map((one) => {
            const Icon = ICONS[one.id];
            const reason = obstacle(one.id, profile);
            return (
              <button
                key={one.id}
                type="button"
                aria-pressed={one.id === id}
                disabled={Boolean(reason)}
                onClick={() => {
                  setId(one.id);
                }}
                className={cx(
                  'flex items-center gap-3 rounded-md border border-line bg-surface px-3 py-2 text-left',
                  'enabled:hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent-soft',
                  'disabled:text-muted',
                )}
              >
                <Icon
                  aria-hidden
                  className={cx('size-5 shrink-0', reason ? 'text-muted' : 'text-accent')}
                />
                <span className="min-w-0">
                  <span className="block font-semibold">{one.title}</span>
                  <span className="block text-sm text-muted">{reason ?? one.question}</span>
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div>
          <OptionsForm analysis={analysis} options={options} profile={profile} change={change} />
        </div>
        <section aria-label="Results" className="min-w-0 space-y-8">
          {(notes.length > 0 || filtered.length > 0 || isPart) && (
            <Notice tone={notes.length ? 'warn' : 'info'} title="About these figures">
              <ul className="list-disc space-y-0.5 pl-4">
                {isPart && (
                  <li>
                    The file has {only}. Totals, shares and places are of what is in the file, not
                    of all trade.
                  </li>
                )}
                {filtered.length > 0 && (
                  <li>Totals and shares are only of {filtered.join(' and ')}.</li>
                )}
                {notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </Notice>
          )}
          {problem ? (
            <ProblemNotice problem={problem} onRetry={retry} />
          ) : !data ? (
            <Loading label="Preparing the report…" rows={12} />
          ) : data.length ? (
            data.map((block) => (
              <Block key={block.id} block={block} title={analysis.title} file={opened.name} />
            ))
          ) : (
            <Empty title="No trade in this selection">
              Choose other periods, partners or products.
            </Empty>
          )}
        </section>
      </div>
    </Page>
  );
}

const Start = ({ children }: { children?: ReactNode }) => (
  <Page
    icon={<SectionIcon to="/analysis" />}
    title="Analyse your file"
    intro="From an Excel or CSV file to tables, charts and an Excel report."
  >
    <div className="space-y-6">
      {children}
      <FileDrop />
      <p className="text-muted">
        No file yet?{' '}
        <Link to="/extract" className="font-medium text-accent underline underline-offset-2">
          Get data from Eurostat
        </Link>{' '}
        first. Other files work too, if they have a row for each month, partner and product code.
      </p>
    </div>
  </Page>
);

export default function MyFile() {
  const { opened, profile, version } = useOwn();
  if (!opened) return <Start />;
  if (!profile)
    return (
      <Page
        title={opened.name}
        actions={
          <Button onClick={closeFile}>
            <FileUp aria-hidden /> Another file
          </Button>
        }
      >
        <Columns key={`${String(version)} ${opened.unclear?.join(' ') ?? ''}`} opened={opened} />
      </Page>
    );
  // A new file starts with its own choices.
  return <Analyse key={version} opened={opened} profile={profile} version={version} />;
}
