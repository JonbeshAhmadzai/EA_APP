import { Link, useNavigate } from '@tanstack/react-router';
import { BookmarkPlus, ClipboardCopy, FileDown, Table2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Cell } from '../analysis/findings';
import { monthLabel } from '../analysis/labels';
import {
  codesOf,
  divisionName,
  divisions,
  EXTRACTED,
  LATEST,
  loadReports,
  partnerName,
  partners,
  products,
  type ReportRows,
} from '../prototype/data';
import {
  example,
  hasFigures,
  reports,
  TOP,
  type Choice,
  type ReportDefinition,
} from '../prototype/reports';
import { queryOf, toSearch } from '../prototype/query';
import { usePrototype } from '../prototype/store';
import {
  destinationsBlock,
  detailBlock,
  focusBlock,
  shareBlocks,
  summaryBlock,
  totalsBlock,
  trendBlock,
  type ReportBlock,
} from '../report/build';
import { Chart } from '../report/Chart';
import { Findings } from '../report/Findings';
import { ReportTable } from '../report/ReportTable';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Dialog } from '../ui/Dialog';
import { Segmented, Select, TextField } from '../ui/Field';
import { Picker } from '../ui/Picker';
import { Empty, Loading, Notice, SourceBadge } from '../ui/Status';
import { Page } from './Page';
import { ReportIcon } from './ReportIcon';

/** Partners that people may expect as reporters. */
const MIRROR = ['GB', 'CH', 'NO', 'IS', 'LI', 'TR'];
const reporters = partners.filter((partner) => partner.is_reporter);

const productOptions = [
  ...divisions.map(({ id, name, codes }) => ({
    value: id,
    label: name,
    code: codes.join(' + '),
    group: 'Divisions',
  })),
  ...products
    .filter(({ level }) => level === 'HS4' || level === 'CN8')
    .map(({ code, level, description }) => ({
      value: code,
      label: description,
      short: code,
      code,
      group: level === 'HS4' ? 'Headings (HS4)' : 'Detailed products (CN8)',
    })),
];
const partnerOptions = partners.map(({ code, name }) => ({ value: code, label: name, code }));

function productName(product: string) {
  return divisionName(product) || `Product ${product}`;
}

/** The settings in words: "EU27 imports, Extra-EU, Extrusions, tonnes". */
function settingsText({ letter, inputs }: ReportDefinition, choice: Choice): string {
  const areas = { extra_eu: 'Extra-EU', intra_eu: 'Intra-EU', all: 'all partners' };
  const who =
    letter === 'E'
      ? 'Member states'
      : choice.reporter === 'EU27_2020'
        ? 'EU27'
        : partnerName(choice.reporter);
  return [
    `${who} ${choice.flow}s`,
    inputs.includes('partners') && areas[choice.partners],
    inputs.includes('partner') && partnerName(choice.partner),
    inputs.includes('product') && productName(choice.product),
    inputs.includes('heading') && choice.heading,
    choice.measure === 'value_eur' ? '€ thousand' : 'tonnes',
  ]
    .filter(Boolean)
    .join(', ');
}

function blocksOf(
  { letter }: ReportDefinition,
  rows: ReportRows,
  choice: Choice,
  price: boolean,
): ReportBlock[] {
  const settings = { latest: LATEST, measure: choice.measure, flow: choice.flow };
  const product = {
    title: productName(choice.product),
    codes: codesOf(choice.product) || choice.product,
  };
  const partner = partnerName(choice.partner);
  const direction = choice.flow === 'import' ? 'from' : 'to';
  switch (letter) {
    case 'A':
      return Object.entries(rows.A).map(([id, block]) =>
        summaryBlock(block, settings, {
          id,
          title: divisionName(id),
          codes: codesOf(id),
          partners: choice.partners,
        }),
      );
    case 'B':
      return [trendBlock(rows.B, settings, { ...product, partners: choice.partners })];
    case 'C':
      return [
        detailBlock(rows.C, settings, {
          title: `${product.title} ${direction} ${partner}`,
          codes: products.find(({ code }) => code === choice.product)?.description ?? '',
          partner,
          price,
        }),
      ];
    case 'D':
      return shareBlocks(
        rows.D,
        settings,
        (code) => products.find((one) => one.code === code)?.description ?? 'Hidden products',
        choice.partners,
      );
    case 'E':
      return [
        destinationsBlock(rows.E, settings, {
          ...product,
          title: `${product.title} ${direction} ${partner}`,
          partner,
        }),
      ];
    case 'F':
      return [
        summaryBlock(rows.F.extra_eu, settings, {
          id: 'extra_eu',
          title: 'Extra-EU',
          partners: 'extra_eu',
        }),
        summaryBlock(rows.F.intra_eu, settings, {
          id: 'intra_eu',
          title: 'Intra-EU',
          partners: 'intra_eu',
        }),
        totalsBlock(rows.F.totals, settings),
      ];
    case 'G':
      return [
        focusBlock(rows.G, settings, { title: `All divisions ${direction} ${partner}`, partner }),
      ];
  }
}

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
      {uses('partner') && (
        <Picker
          single
          label="Partner"
          className="w-44"
          options={partnerOptions}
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
          options={[
            { value: 'EU27_2020', label: 'EU27' },
            ...reporters.map(({ code, name }) => ({ value: code, label: name })),
          ]}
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
            onChange({ top: TOP.find((one) => one === value) });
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

function Block({
  block,
  storeKey,
  choice,
}: {
  block: ReportBlock;
  storeKey: string;
  choice: Choice;
}) {
  const { sentences, editSentence } = usePrototype();
  const [shown, setShown] = useState<{ index: number; cells: Cell[] }>();
  const chart = block.chart && <Chart title={block.chart.title} spec={block.chart.spec} />;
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
      edited={sentences[storeKey] ?? {}}
      onEdit={(index, text) => {
        editSentence(storeKey, index, text);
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

function Footer({ report, choice }: { report: ReportDefinition; choice: Choice }) {
  const { letter, inputs } = report;
  const ranked = letter !== 'C' && letter !== 'G';
  return (
    <footer className="text-sm text-muted">
      <p>
        Source: Eurostat Comext DS-045409. Data as of {monthLabel(LATEST)}, extracted {EXTRACTED}.{' '}
        {choice.flow === 'import' ? 'Imports' : 'Exports'},{' '}
        {choice.measure === 'value_eur' ? '€ thousand' : 'tonnes'}.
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
            {partnerName(choice.partner)} doesn’t report to Comext. These figures are what EU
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
  const { savePreset, say } = usePrototype();
  const [name, setName] = useState(report.title);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Save as preset"
      description="A preset remembers this report and its settings. It always opens with the latest figures."
      onSubmit={() => {
        savePreset({
          name: name.trim(),
          report: report.id,
          choice,
          text: settingsText(report, choice),
        });
        say('Preset saved.');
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
      choice={{ ...example(report.letter), ...settings }}
    />
  );
}

function ReportView({ report, choice }: { report: ReportDefinition; choice: Choice }) {
  const navigate = useNavigate();
  const { preview, setPreview, visit, say } = usePrototype();
  const [loaded, setLoaded] = useState<{ key: string; rows: ReportRows }>();
  const [price, setPrice] = useState(false);
  const [saving, setSaving] = useState(false);
  const { flow, measure } = choice;
  const { letter } = report;
  const key = `${flow}-${measure}`;

  useEffect(() => {
    let current = true;
    void loadReports(flow, measure).then((rows) => {
      if (current) setLoaded({ key, rows });
    });
    return () => {
      current = false;
    };
  }, [flow, measure, key]);

  const text = `${report.title}: ${settingsText(report, choice)}`;
  useEffect(() => {
    visit({ report: report.id, choice, text });
    // The text has every setting, and the choice is a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const rows = loaded?.key === key ? loaded.rows : undefined;
  const blocks = useMemo(
    () => (rows ? blocksOf(report, rows, choice, price) : []),
    // The choice is a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, report, price, choice.partner, choice.product, choice.partners],
  );
  // The browser looked for the block in the address before its figures were here.
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || !blocks.length) return;
    jumped.current = true;
    // Not decoded: the ids of blocks are plain, and decoding fails on a mistyped address.
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, [blocks]);

  const open = (search: Partial<Choice>) => {
    void navigate({
      to: '/analysis/$report',
      params: { report: report.id },
      search,
      replace: true,
    });
  };

  const ready = preview !== 'loading' && preview !== 'error' && preview !== 'empty';
  const tabs = ready && blocks.length > 2 && hasFigures(report, choice) ? blocks : undefined;

  const content = () => {
    if (preview === 'loading' || (preview === 'normal' && !rows))
      return <Loading label={`Loading ${report.title}…`} rows={12} />;
    if (preview === 'error')
      return (
        <Notice
          tone="danger"
          title="The figures could not be loaded"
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
          The data server didn’t answer. Check your connection and try again. Your settings are
          kept.
        </Notice>
      );
    if (preview === 'empty')
      return (
        <Empty title="No trade recorded for these settings">
          Eurostat has no figures for this combination since 2023. Try the other flow, another
          product or another partner.
        </Empty>
      );
    if (!hasFigures(report, choice))
      return (
        <Empty
          title="The prototype has no figures for these settings"
          action={
            <Button
              look="primary"
              onClick={() => {
                open({});
              }}
            >
              Back to the example
            </Button>
          }
        >
          Only flow and measure change the figures here. The finished app answers every combination.
        </Empty>
      );
    return (
      <>
        {report.letter === 'C' && (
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
        {blocks.map((block) => (
          <Block
            key={`${key}-${block.id}`}
            block={block}
            choice={choice}
            storeKey={`${report.id}-${key}-${block.id}`}
          />
        ))}
        <Footer report={report} choice={choice} />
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
              say('The finished app copies the SQL query and the settings.');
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
              const blocks =
                letter === 'G' ? divisions.map(({ id }) => id) : Object.keys(rows?.A ?? {});
              void navigate({
                to: '/explorer',
                search: toSearch(queryOf(report, choice, blocks)),
              });
              if (report.inputs.includes('partners') && choice.partners !== 'all')
                say('Data explorer shows all partners, inside and outside the EU.');
            }}
          >
            <Table2 aria-hidden /> Open in Data explorer
          </Button>
          <Button
            look="primary"
            onClick={() => {
              say('The prototype doesn’t make files. The finished app saves an Excel file here.');
            }}
          >
            <FileDown aria-hidden /> Export to Excel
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
              open({ ...choice, ...next });
            }}
          />
          <SourceBadge source="base" extracted={EXTRACTED} />
        </div>
      }
    >
      <div className="space-y-6">{content()}</div>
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
