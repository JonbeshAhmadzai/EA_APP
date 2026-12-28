import { Link, useNavigate } from '@tanstack/react-router';
import { BookmarkPlus, ClipboardCopy, FileDown, ImageDown, Table2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Cell } from '../analysis/findings';
import { monthLabel } from '../analysis/labels';
import type { Row } from '../analysis/queries';
import {
  countryName,
  countryOptions,
  dateLabel,
  divisionName,
  divisions,
  EXTRACTED,
  FIRST,
  LATEST,
  productOptions,
  products,
  reporterOptions,
} from '../data/codes';
import { attempt, say } from '../data/messages';
import { useLoadAll } from '../data/useLoad';
import { savePreset, saveSentence, useWorkspace, visit, type Pull } from '../data/workspace';
import { copyText } from '../exports/copy';
import type { ReportBlock } from '../report/build';
import { Chart } from '../report/Chart';
import { Findings } from '../report/Findings';
import { ReportTable } from '../report/ReportTable';
import { blocksOf, hasTrade, nameParts, settingsText, usedChoice } from '../reports/blocks';
import { missingMonths, pullsFor, run, stepsOf } from '../reports/load';
import { queryOf, toSearch } from '../reports/query';
import {
  defaultsOf,
  FIRST_YEARS,
  MIRROR,
  reports,
  TOP,
  type Choice,
  type ReportDefinition,
} from '../reports/reports';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Dialog } from '../ui/Dialog';
import { Segmented, Select, TextField } from '../ui/Field';
import { Picker } from '../ui/Picker';
import { ProblemNotice } from '../ui/ProblemNotice';
import { Empty, Loading, SourceBadge } from '../ui/Status';
import { Page } from './Page';
import { ReportIcon } from './ReportIcon';

/** The settings, in one row above the report. */
function Filters({
  report,
  choice,
  onChange,
}: {
  report: ReportDefinition;
  choice: Choice;
  onChange: (change: Partial<Choice>) => void;
}) {
  const uses = (input: ReportDefinition['inputs'][number]) => report.inputs.includes(input);
  return (
    <section aria-label="Settings" className="flex flex-wrap items-end gap-x-4 gap-y-3">
      {uses('group') && (
        <Select
          label="Product group"
          className="w-52"
          value={choice.group}
          options={[
            { value: 'all', label: 'All in the report' },
            ...divisions.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          onChange={(group) => {
            onChange({ group });
          }}
        />
      )}
      {uses('partner') && (
        <Picker
          single
          label="Partner"
          className="w-44"
          options={countryOptions}
          selected={[choice.partner]}
          onChange={([partner]) => {
            onChange({ partner });
          }}
        />
      )}
      {uses('product') && (
        <Picker
          single
          label="Product"
          className="w-60"
          options={productOptions}
          selected={[choice.product]}
          onChange={([product]) => {
            onChange({ product });
          }}
        />
      )}
      {uses('heading') && (
        <Select
          label="Heading"
          className="w-52"
          value={choice.heading}
          options={products
            .filter(({ level }) => level === 'HS4')
            .map(({ code, description }) => ({ value: code, label: `${code} ${description}` }))}
          onChange={(heading) => {
            onChange({ heading });
          }}
        />
      )}
      {report.letter !== 'E' && (
        <Select
          label="Reporter"
          className="w-36"
          value={choice.reporter}
          options={reporterOptions}
          onChange={(reporter) => {
            onChange({ reporter });
          }}
        />
      )}
      <Segmented
        label="Flow"
        value={choice.flow}
        options={[
          { value: 'import', label: 'Imports' },
          { value: 'export', label: 'Exports' },
        ]}
        onChange={(flow) => {
          onChange({ flow });
        }}
      />
      {uses('partners') && (
        <Segmented
          label="Partners"
          value={choice.partners}
          options={[
            { value: 'extra_eu', label: 'Extra-EU' },
            { value: 'intra_eu', label: 'Intra-EU' },
            { value: 'all', label: 'All' },
          ]}
          onChange={(value) => {
            onChange({ partners: value });
          }}
        />
      )}
      {uses('top') && (
        <Select
          label="Partners shown"
          className="w-28"
          value={choice.top}
          options={TOP.map((value) => ({ value, label: `Top ${value}` }))}
          onChange={(value) => {
            onChange({ top: value });
          }}
        />
      )}
      {uses('from') && (
        <Select
          label="Since"
          className="w-24"
          value={choice.from}
          options={FIRST_YEARS.map((value) => ({ value, label: value }))}
          onChange={(from) => {
            onChange({ from });
          }}
        />
      )}
      <Segmented
        label="Measure"
        value={choice.measure}
        options={[
          { value: 'qty_tonnes', label: 'Tonnes' },
          { value: 'value_eur', label: '€ thousand' },
        ]}
        onChange={(measure) => {
          onChange({ measure });
        }}
      />
    </section>
  );
}

/** The person's own versions of the sentences of a block, by their number. */
function ownSentences(sentences: Record<string, string>, key: string, block: ReportBlock) {
  return Object.fromEntries(
    block.findings.flatMap((_, index) => {
      const own = sentences[`${key}|${String(index)}`];
      return own === undefined ? [] : [[index, own]];
    }),
  ) as Record<number, string>;
}

function Block({
  block,
  storeKey,
  choice,
  report,
}: {
  block: ReportBlock;
  storeKey: string;
  choice: Choice;
  report: ReportDefinition;
}) {
  const { sentences } = useWorkspace();
  const [shown, setShown] = useState<{ index: number; cells: Cell[] }>();
  const { chart: figure } = block;
  const chart = figure && (
    <Chart
      title={figure.title}
      spec={figure.spec}
      action={
        <Button
          look="quiet"
          square
          aria-label={`Save the chart of ${block.title} as a picture`}
          title="Save as a picture"
          onClick={() => {
            void attempt(async () => {
              const { exportChart } = await import('../exports/report');
              await exportChart(
                [...nameParts(report, choice), block.title],
                `${figure.title} (${settingsText(report, choice)})`,
                figure.spec,
              );
            }, 'Picture saved in your downloads.');
          }}
        >
          <ImageDown aria-hidden />
        </Button>
      }
    />
  );
  const tables = block.tables.map((table) => (
    <ReportTable
      key={table.caption}
      {...table}
      marked={shown?.cells}
      linkTo={(product, name) => (
        <Link
          to="/analysis/$report"
          params={{ report: 'partner_product_detail' }}
          search={{ ...choice, product }}
          className="underline decoration-control underline-offset-2 hover:text-accent"
        >
          {name}
        </Link>
      )}
    />
  ));
  const findings = (
    <Findings
      wide={!block.chartFirst && chart !== undefined}
      findings={block.findings}
      edited={ownSentences(sentences, storeKey, block)}
      onEdit={(index, text) => {
        void attempt(() => saveSentence(`${storeKey}|${String(index)}`, text));
      }}
      shown={shown?.index}
      onShow={(index, cells) => {
        setShown(index === undefined ? undefined : { index, cells });
        const [cell] = cells;
        if (cell) {
          document
            .querySelector(`[id="${block.id}"] [data-cell="${String(cell.row)}:${cell.column}"]`)
            ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }}
    />
  );
  return (
    <section
      id={block.id}
      aria-labelledby={`${block.id}-title`}
      className="rounded-lg border border-line bg-surface shadow-xs"
    >
      <h2
        id={`${block.id}-title`}
        className="flex flex-wrap items-baseline gap-x-2 border-b border-line px-5 py-3 text-lg"
      >
        {block.title}
        {block.codes && (
          <span className="text-base font-normal text-muted [font-stretch:100%]">
            {block.codes}
          </span>
        )}
      </h2>
      {block.chartFirst ? (
        <div className="grid gap-x-6 gap-y-5 p-5 min-[1440px]:grid-cols-[minmax(0,1fr)_20rem]">
          {chart}
          <div className="min-[1440px]:col-start-2 min-[1440px]:row-span-2 min-[1440px]:row-start-1">
            {findings}
          </div>
          <div className="min-w-0 space-y-5">{tables}</div>
        </div>
      ) : (
        <div
          className={cx(
            'grid gap-x-6 gap-y-5 p-5',
            chart
              ? 'min-[1440px]:grid-cols-[minmax(0,1fr)_25rem]'
              : 'min-[1440px]:grid-cols-[minmax(0,1fr)_20rem]',
          )}
        >
          <div className="min-w-0 space-y-5">{tables}</div>
          <div className={cx(chart && 'min-[1440px]:col-span-2 min-[1440px]:row-start-2')}>
            {findings}
          </div>
          {chart}
        </div>
      )}
    </section>
  );
}

function Footer({
  report,
  choice,
  pulls,
}: {
  report: ReportDefinition;
  choice: Choice;
  pulls: Pull[];
}) {
  const { letter, inputs } = report;
  const ranked = letter !== 'C' && letter !== 'G';
  return (
    <footer className="text-sm text-muted">
      <p>
        Source: Eurostat Comext DS-045409. Data as of {monthLabel(LATEST)}, extracted {EXTRACTED}.{' '}
        {choice.flow === 'import' ? 'Imports' : 'Exports'},{' '}
        {choice.measure === 'value_eur' ? '€ thousand' : 'tonnes'}.
        {pulls.length > 0 &&
          ` Months before ${monthLabel(FIRST)} come from your own extracts of ${pulls.map(({ extracted }) => dateLabel(extracted)).join(', ')}.`}
      </p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
        <li>– means that no trade was recorded. 0 means less than half a unit.</li>
        {ranked && (
          <li>
            {letter === 'E'
              ? 'The rest is every member state without its own row.'
              : 'The rest is every partner without its own row, including partners that Eurostat doesn’t name.'}
          </li>
        )}
        {letter === 'D' && (
          <li>A star marks the watch list, which is always shown, also outside the top 10.</li>
        )}
        <li>
          Confidential products are counted in codes that end in XX. Eurostat doesn’t say what they
          are.
        </li>
        {inputs.includes('partner') && MIRROR.includes(choice.partner) && (
          <li>
            {countryName(choice.partner)} doesn’t report to Comext. These figures are what EU
            countries declare.
          </li>
        )}
      </ul>
    </footer>
  );
}

function SavePreset({
  open,
  onClose,
  report,
  choice,
}: {
  open: boolean;
  onClose: () => void;
  report: ReportDefinition;
  choice: Choice;
}) {
  const [name, setName] = useState(report.title);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Save as preset"
      description="A preset remembers this report and its settings. It always opens with the latest figures."
      onSubmit={() => {
        void attempt(
          () =>
            savePreset({
              name: name.trim(),
              report: report.id,
              choice: usedChoice(report, choice),
              text: settingsText(report, choice),
            }),
          'Preset saved.',
        );
        onClose();
      }}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" disabled={!name.trim()}>
            Save preset
          </Button>
        </>
      }
    >
      <TextField label="Name" value={name} onChange={setName} />
    </Dialog>
  );
}

/** `settings` are those in the address. The others have their default. */
export default function Report({ id, settings }: { id: string; settings: Partial<Choice> }) {
  const report = reports.find((one) => one.id === id);
  if (!report) {
    return (
      <Page title="Report not found">
        <Empty
          title={`There is no report “${id}”`}
          action={
            <Link to="/analysis" className="text-accent underline underline-offset-2">
              See all reports
            </Link>
          }
        >
          The address may be old or mistyped.
        </Empty>
      </Page>
    );
  }
  return (
    <ReportView
      key={report.id}
      report={report}
      choice={{ ...defaultsOf(report.letter), ...settings }}
    />
  );
}

interface Shown {
  choice: Choice;
  /** Per query of the report. Undefined while it loads. */
  answers: { id: string; rows: Row[] | undefined }[];
}

function ReportView({ report, choice }: { report: ReportDefinition; choice: Choice }) {
  const navigate = useNavigate();
  const { mode, pulls, sentences } = useWorkspace();
  const [price, setPrice] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { letter } = report;

  const steps = stepsOf(report, choice);
  const first = steps.map(({ need }) => need.first).toSorted()[0] ?? FIRST;
  const query = { ...queryOf(report, choice), from: first };
  // Months before the shared base come from the workspace. So wait until it is open.
  const early = first < FIRST;
  const used = early ? pullsFor(query, pulls) : [];
  const missing = early && mode ? missingMonths(query, pulls) : [];
  const { data, problem, retry } = useLoadAll(
    (early && !mode) || missing.length
      ? []
      : steps.map((step) => ({
          key: JSON.stringify([step, used.map(({ id }) => id)]),
          load: () => run(step),
        })),
  );
  const complete = data.length > 0 && data.every((rows) => rows !== undefined);
  const started = data.some((rows) => rows !== undefined);

  // While new figures load, the old ones stay, with the settings that they belong to.
  const [before, setBefore] = useState<Shown>();
  const key = JSON.stringify([usedChoice(report, choice), used.map(({ id }) => id)]);
  const now: Shown = {
    choice,
    answers: steps.map(({ id }, index) => ({ id, rows: data[index] })),
  };
  useEffect(() => {
    if (complete) setBefore(now);
    // The key and `complete` describe the figures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, complete]);
  const waiting = !started && !problem && !missing.length && before !== undefined;
  const shown = waiting ? before : now;

  const text = `${report.title}: ${settingsText(report, choice)}`;
  useEffect(() => {
    if (mode)
      void attempt(() => visit({ report: report.id, choice: usedChoice(report, choice), text }));
    // The text has every setting, and the choice is a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, mode === undefined]);

  const answered = shown.answers.map(({ rows }) => rows);
  const blocks = useMemo(
    () =>
      shown.answers.map(({ id, rows }) => ({
        id,
        blocks: rows && blocksOf(report, id, rows, shown.choice, price),
      })),
    // The answers are new objects on every render, but their rows are not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [...Array.from({ length: 10 }, (_, index) => answered[index]), report, price],
  );
  const ready = blocks.flatMap((one) => one.blocks ?? []);
  const storeKey = (block: ReportBlock) =>
    [report.id, JSON.stringify(usedChoice(report, shown.choice)), LATEST, block.id].join('|');

  // The browser looked for the block in the address before its figures were here.
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || !complete) return;
    jumped.current = true;
    // Not decoded: the ids of blocks are plain, and decoding fails on a mistyped address.
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, [complete]);

  const open = (search: Partial<Choice>) => {
    void navigate({
      to: '/analysis/$report',
      params: { report: report.id },
      search,
      replace: true,
    });
  };

  const empty = complete && !data.some((rows) => rows && hasTrade(rows));
  const tabs = !empty && !problem && !missing.length && ready.length > 2 ? ready : undefined;

  const content = () => {
    if (missing.length)
      return (
        <Empty
          title={`The app has no figures before ${monthLabel(FIRST)}`}
          action={
            <Button
              look="primary"
              onClick={() => {
                void navigate({
                  to: '/explorer',
                  search: toSearch({ ...query, to: missing.at(-1) ?? query.to }),
                });
              }}
            >
              Extract them in Data explorer
            </Button>
          }
        >
          This report needs {monthLabel(missing[0] ?? first)} to{' '}
          {monthLabel(missing.at(-1) ?? first)}
          {letter === 'C' && ', also for the 12-month average'}. Extract them from Eurostat once,
          and the report uses them from then on.
        </Empty>
      );
    if (problem) return <ProblemNotice problem={problem} onRetry={retry} />;
    if (!started && !waiting) return <Loading label={`Loading ${report.title}…`} rows={12} />;
    if (empty)
      return (
        <Empty title="No trade recorded for these settings">
          Eurostat has no figures for this combination since {first.slice(0, 4)}. Try the other
          flow, another product or another partner.
        </Empty>
      );
    return (
      <>
        {letter === 'C' && (
          <label className="flex w-fit items-center gap-2">
            <input
              type="checkbox"
              className="size-4 accent-accent"
              checked={price}
              onChange={(event) => {
                setPrice(event.target.checked);
              }}
            />
            Show the average price (€/t)
          </label>
        )}
        {blocks.map(({ id, blocks: some }) =>
          some ? (
            some.map((block) => (
              <Block
                key={storeKey(block)}
                block={block}
                choice={shown.choice}
                report={report}
                storeKey={storeKey(block)}
              />
            ))
          ) : (
            <section key={id} id={id}>
              <Loading label={`Loading ${divisionName(id) || id}…`} />
            </section>
          ),
        )}
        <Footer report={report} choice={shown.choice} pulls={used} />
      </>
    );
  };

  return (
    <Page
      title={report.title}
      icon={<ReportIcon letter={letter} />}
      intro={report.question}
      actions={
        <>
          <Button
            onClick={() => {
              void attempt(
                () => navigator.clipboard.writeText(copyText(text, steps, used.length > 0)),
                'Copied: the SQL query, with these settings and the addresses of the data.',
              );
            }}
          >
            <ClipboardCopy aria-hidden /> Copy query
          </Button>
          <Button
            onClick={() => {
              setSaving(true);
            }}
          >
            <BookmarkPlus aria-hidden /> Save as preset
          </Button>
          <Button
            onClick={() => {
              void navigate({ to: '/explorer', search: toSearch(queryOf(report, choice)) });
            }}
          >
            <Table2 aria-hidden /> Open in Data explorer
          </Button>
          <Button
            look="primary"
            disabled={!complete || empty || exporting}
            onClick={() => {
              setExporting(true);
              void attempt(async () => {
                const { exportReport } = await import('../exports/report');
                const { name, complete: whole } = await exportReport({
                  report,
                  choice,
                  pulls: used,
                  blocks: ready.map((block) => {
                    const own = ownSentences(sentences, storeKey(block), block);
                    return {
                      block,
                      sentences: block.findings.map(({ text }, index) => own[index] ?? text),
                    };
                  }),
                });
                say(
                  whole
                    ? `Saved ${name} in your downloads.`
                    : `Saved ${name}, without the sheet “data”: it would be too large. Export one product group to get it.`,
                );
              }).finally(() => {
                setExporting(false);
              });
            }}
          >
            <FileDown aria-hidden /> {exporting ? 'Making the file…' : 'Export to Excel'}
          </Button>
        </>
      }
      tabs={tabs}
      settings={
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <Filters
            report={report}
            choice={choice}
            onChange={(next) => {
              open(usedChoice(report, { ...choice, ...next }));
            }}
          />
          <div className="flex flex-col items-end gap-1">
            <SourceBadge source="base" extracted={EXTRACTED} />
            {used.slice(0, 1).map(({ id, extracted }) => (
              <SourceBadge key={id} source="pull" extracted={dateLabel(extracted)} />
            ))}
          </div>
        </div>
      }
    >
      <p role="status" className="sr-only">
        {waiting ? 'Updating the figures…' : ''}
      </p>
      <div
        aria-busy={waiting}
        inert={waiting}
        className={cx('space-y-6', waiting && 'opacity-50 transition-opacity delay-150')}
      >
        {content()}
      </div>
      <SavePreset
        open={saving}
        onClose={() => {
          setSaving(false);
        }}
        report={report}
        choice={choice}
      />
    </Page>
  );
}
