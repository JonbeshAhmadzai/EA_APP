import { useNavigate } from '@tanstack/react-router';
import { ArrowRight, ChartColumn, CloudDownload, FileDown } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { record } from '../accounts/account';
import { monthLabel } from '../analysis/labels';
import {
  countLabel,
  countryOptions,
  LATEST,
  products,
  reporterName,
  reporterOptions,
} from '../data/codes';
import type { Problem } from '../data/base';
import { useConnection } from '../data/connection';
import {
  askLive,
  codesAt,
  isTooLarge,
  LEVELS,
  type Level,
  type LiveQuery,
  type LiveRow,
} from '../data/eurostat';
import { attempt, say } from '../data/messages';
import { problemOf } from '../data/useLoad';
import { AREAS, partnerText } from '../reports/query';
import { Button } from '../ui/Button';
import { Checkbox, Segmented, TextField } from '../ui/Field';
import { Picker, type PickerOption } from '../ui/Picker';
import { ProblemNotice } from '../ui/ProblemNotice';
import { Badge, Empty, Loading, Notice } from '../ui/Status';
import { Page } from './Page';
import { SectionIcon } from './SectionIcon';

const Grid = lazy(() => import('../ui/Grid'));

interface Result {
  query: LiveQuery;
  rows: LiveRow[];
  /** When Eurostat was asked. */
  at: string;
}

const YEAR = Number(LATEST.slice(0, 4));
/** The form and the last answer, while the app is open. Nothing of it is saved. */
const useLive = create<{ form: LiveQuery; descriptions: boolean; result?: Result }>()(() => ({
  form: {
    level: 'HS4',
    products: ['7604', '7606'],
    partners: [],
    reporters: ['EU27_2020'],
    flows: ['import'],
    from: `${String(YEAR - 2)}-01`,
    to: LATEST,
  },
  descriptions: true,
}));

const partnerOptions = [
  ...Object.entries(AREAS).map(([value, label]) => ({ value, label, group: 'Trade areas' })),
  ...countryOptions.map((option) => ({ ...option, group: 'Countries' })),
];
const NAMES: Record<Level, string> = {
  HS2: 'Chapters (HS2)',
  HS4: 'Headings (HS4)',
  HS6: 'Subheadings (HS6)',
  CN8: 'Detailed products (CN8)',
};
const levels = Object.keys(LEVELS) as Level[];

/** The codes of a level, and the shorter ones that stand for all codes inside them. */
function optionsAt(level: Level): PickerOption[] {
  const until = levels.indexOf(level);
  return [level, ...levels.slice(0, until)].flatMap((one) =>
    products
      .filter((product) => product.level === one)
      .map(({ code, description }) => ({
        value: code,
        code,
        short: code,
        label: description,
        group: one === level ? NAMES[one] : `Every ${level} code inside a ${one} code`,
      })),
  );
}

/** To start with. They only fill the form in. */
const EXAMPLES: { title: string; text: string; query: Partial<LiveQuery> }[] = [
  {
    title: 'All aluminium, by heading',
    text: 'Chapter 76 at HS4, EU27 imports from all partners',
    query: { level: 'HS4', products: ['76'], partners: [], flows: ['import'] },
  },
  {
    title: 'Extrusions in detail',
    text: '7604 at CN8, EU27 imports from all partners',
    query: { level: 'CN8', products: ['7604'], partners: [], flows: ['import'] },
  },
  {
    title: 'Foil from China and Türkiye',
    text: '7607 at HS6, EU27 imports',
    query: { level: 'HS6', products: ['7607'], partners: ['CN', 'TR'], flows: ['import'] },
  },
  {
    title: 'Primary and scrap, both ways',
    text: '7601 and 7602 at HS4, EU27 imports and exports',
    query: {
      level: 'HS4',
      products: ['7601', '7602'],
      partners: [],
      flows: ['import', 'export'],
    },
  },
];

const isMonth = (value: string) => /^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(value);
const isReady = ({ products: chosen, reporters, flows, from, to }: LiveQuery) =>
  chosen.length > 0 &&
  reporters.length > 0 &&
  flows.length > 0 &&
  isMonth(from) &&
  isMonth(to) &&
  from <= to;

function textOf({ level, products: chosen, partners, reporters, flows, from, to }: LiveQuery) {
  const some = (names: string[], what: string) =>
    names.length > 4 ? `${String(names.length)} ${what}` : names.join(', ');
  return [
    `${level}: ${some(chosen, 'products')}`,
    `${some(reporters.map(reporterName), 'reporters')} ${flows.map((flow) => `${flow}s`).join(' and ')}`,
    partners.length ? some(partners.map(partnerText), 'partners') : 'all partners',
    `${monthLabel(from)} to ${monthLabel(to)}`,
  ].join(' · ');
}

const FIELDS = ['period', 'partner_name', 'flow', 'product', 'value_eur', 'qty_tonnes'];

export default function GetData() {
  const navigate = useNavigate();
  const { offline } = useConnection();
  const { form, descriptions, result } = useLive();
  const [progress, setProgress] = useState<{ done: number; all: number }>();
  const [refused, setRefused] = useState<Problem>();
  const [busy, setBusy] = useState(false);
  const cancel = useRef<AbortController>(undefined);
  useEffect(
    () => () => {
      cancel.current?.abort();
    },
    [],
  );

  const change = (next: Partial<LiveQuery>) => {
    useLive.setState({ form: { ...form, ...next } });
  };
  const changeLevel = (level: Level) => {
    // A longer code becomes the code of this level that it belongs to.
    const cut = form.products.map((code) => code.slice(0, LEVELS[level]));
    change({ level, products: [...new Set(cut)] });
  };
  const options = useMemo(() => optionsAt(form.level), [form.level]);
  const codes = codesAt(form.level, form.products);
  const ready = isReady(form);
  const tooLarge = ready && isTooLarge(form);
  // Chapters 26, 28 and 87 are mostly about other things.
  const wide = form.level === 'HS2' ? codes.filter((code) => code !== '76') : [];
  const severalReporters = (result?.query.reporters.length ?? 0) > 1;
  const fields = useMemo(
    () => [
      ...FIELDS,
      ...(descriptions ? ['description'] : []),
      ...(severalReporters ? ['reporter'] : []),
    ],
    [descriptions, severalReporters],
  );

  const ask = () => {
    setRefused(undefined);
    const controller = new AbortController();
    cancel.current = controller;
    askLive(form, controller.signal, (done, all) => {
      setProgress({ done, all });
    })
      .then(
        (rows) => {
          const at = `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
          record('got_data', textOf(form));
          useLive.setState({ result: { query: form, rows, at } });
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setRefused(problemOf(error));
        },
      )
      .finally(() => {
        setProgress(undefined);
      });
  };

  const download = (kind: 'csv' | 'xlsx') => () => {
    if (!result) return;
    setBusy(true);
    void attempt(async () => {
      const { saveLive } = await import('../own/export');
      const name = await saveLive(result.query, result.rows, descriptions, result.at, kind);
      say(`Saved ${name} in your downloads.`);
    }).finally(() => {
      setBusy(false);
    });
  };
  const analyse = () => {
    if (!result) return;
    setBusy(true);
    void attempt(async () => {
      const [{ liveCsv, liveName }, { openFile }] = await Promise.all([
        import('../own/export'),
        import('../own/file'),
      ]);
      // The same way as a file that is plugged in, so that both give the same figures.
      await openFile(
        new File([liveCsv(result.rows, true)], liveName(result.query, 'csv'), { type: 'text/csv' }),
        '.',
      );
      await navigate({ to: '/analysis/file' });
    }).finally(() => {
      setBusy(false);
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
            onClick={() => {
              cancel.current?.abort();
              say('Stopped.');
            }}
          >
            Stop
          </Button>
        </div>
      );
    if (refused) return <ProblemNotice problem={refused} onRetry={ask} />;
    if (!result)
      return (
        <div className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-lg">Choose what you need, then get it from Eurostat</h2>
          <p className="mt-1 max-w-prose text-muted">
            The app asks Eurostat at that moment, and gives you an Excel or CSV file. Nothing is
            stored in the app.
          </p>
          <h3 className="mt-5 mb-2">Or start from an example</h3>
          <ul className="grid gap-3 md:grid-cols-2">
            {EXAMPLES.map(({ title, text, query }) => (
              <li key={title}>
                <button
                  type="button"
                  className="flex h-full w-full items-center gap-3 rounded-md border border-line px-3.5 py-3 text-left hover:border-accent hover:bg-accent-soft"
                  onClick={() => {
                    change({ reporters: ['EU27_2020'], ...query });
                    say('The form is filled in. Change what you like, then get the data.');
                  }}
                >
                  <span className="flex-1">
                    <span className="block font-semibold">{title}</span>
                    <span className="block text-sm text-muted">{text}</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-accent" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      );
    if (!result.rows.length)
      return (
        <Empty title="No trade recorded">
          Eurostat has no figures for these products, countries and months. The newest months may
          not be published yet.
        </Empty>
      );
    return (
      <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <Badge look="accent">Live from Eurostat</Badge> {result.at}
            <Badge>{countLabel(result.rows.length)} rows</Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={download('xlsx')}
              disabled={busy || result.rows.length > 100_000}
              title={
                result.rows.length > 100_000
                  ? 'Too many rows for an Excel file. Use CSV.'
                  : undefined
              }
            >
              <FileDown aria-hidden /> Excel file
            </Button>
            <Button onClick={download('csv')} disabled={busy}>
              <FileDown aria-hidden /> CSV file
            </Button>
            <Button look="primary" onClick={analyse} disabled={busy}>
              <ChartColumn aria-hidden /> Analyse this data
            </Button>
          </div>
        </div>
        <Suspense fallback={<Loading label="Preparing the table…" />}>
          <Grid rows={result.rows} fields={fields} />
        </Suspense>
      </>
    );
  };

  return (
    <Page
      icon={<SectionIcon to="/extract" />}
      title="Get data"
      intro="Straight from Eurostat, as an Excel or CSV file. Nothing is stored."
    >
      <div className="grid gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <form
          aria-label="What you need"
          className="h-fit space-y-3.5 rounded-lg border border-line bg-surface p-4 shadow-xs"
          onSubmit={(event) => {
            event.preventDefault();
            ask();
          }}
        >
          <Segmented
            label="Product level"
            value={form.level}
            options={levels.map((level) => ({ value: level, label: level }))}
            onChange={changeLevel}
          />
          <Picker
            label="Products"
            options={options}
            selected={form.products}
            onChange={(selected) => {
              change({ products: selected });
            }}
          />
          <p className="text-xs text-muted">
            {codes.length === 1 ? '1 code' : `${String(codes.length)} codes`} at level {form.level}
          </p>
          <Checkbox
            label="With product descriptions"
            checked={descriptions}
            onChange={(checked) => {
              useLive.setState({ descriptions: checked });
            }}
          />
          <Picker
            label="Partners"
            placeholder="All partners"
            options={partnerOptions}
            selected={form.partners}
            onChange={(selected) => {
              change({ partners: selected });
            }}
          />
          <Picker
            label="Reporters"
            options={reporterOptions}
            selected={form.reporters}
            onChange={(selected) => {
              change({ reporters: selected });
            }}
          />
          <Segmented
            label="Flow"
            value={form.flows.length > 1 ? 'both' : (form.flows[0] ?? 'import')}
            options={[
              { value: 'import', label: 'Imports' },
              { value: 'export', label: 'Exports' },
              { value: 'both', label: 'Both' },
            ]}
            onChange={(flow) => {
              change({ flows: flow === 'both' ? ['import', 'export'] : [flow] });
            }}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="From month"
              placeholder="2024-01"
              value={form.from}
              onChange={(from) => {
                change({ from: from.trim() });
              }}
            />
            <TextField
              label="To month"
              placeholder={LATEST}
              value={form.to}
              onChange={(to) => {
                change({ to: to.trim() });
              }}
            />
          </div>
          {!ready && (
            <p className="text-sm text-danger" role="alert">
              Choose at least one product and one reporter, and write months like 2024-01, the
              earlier one first.
            </p>
          )}
          {tooLarge && (
            <p className="text-sm text-danger" role="alert">
              That is too much for one file. Choose fewer products, reporters or months.
            </p>
          )}
          {wide.length > 0 && (
            <Notice tone="warn" title={`${wide.join(', ')}: more than aluminium`}>
              At HS2, Eurostat gives the whole chapter. 87, for example, is all vehicles. For
              aluminium only, use HS4, HS6 or CN8.
            </Notice>
          )}
          {isMonth(form.to) && form.to > LATEST && (
            <Notice tone="warn">
              Months after {monthLabel(LATEST)} may be incomplete: trade between EU countries comes
              about a month later.
            </Notice>
          )}
          <div className="border-t border-line pt-3.5">
            <Button
              look="primary"
              type="submit"
              className="w-full"
              disabled={!ready || tooLarge || offline || Boolean(progress)}
            >
              <CloudDownload aria-hidden /> Get data from Eurostat
            </Button>
          </div>
        </form>
        <section aria-label="Results" className="min-w-0">
          {result && !progress && !refused && (
            <h2 className="mb-3 text-base">{textOf(result.query)}</h2>
          )}
          {result &&
            !progress &&
            !refused &&
            JSON.stringify(result.query) !== JSON.stringify(form) && (
              <div className="mb-3">
                <Notice tone="warn" title="You changed the settings">
                  These results are still for the settings above. Get the data again to update them.
                </Notice>
              </div>
            )}
          {results()}
        </section>
      </div>
    </Page>
  );
}
