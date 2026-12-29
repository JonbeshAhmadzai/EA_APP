import type { ReactNode } from 'react';
import { Page } from './Page';
import { SectionIcon } from './SectionIcon';

const WORDS: [string, ReactNode][] = [
  ['CN8', 'The EU’s 8-digit product code. 76042910 is one kind of aluminium bar or profile.'],
  [
    'HS2, HS4, HS6',
    'The first two, four or six digits, used worldwide. 76 is aluminium, 7604 is bars, rods and profiles.',
  ],
  ['Division', 'A group of codes in this app. Extrusions are 7604 and 7608 together.'],
  ['Reporter', 'The EU country that declared the trade, or the EU27 as a whole.'],
  ['Partner', 'The country on the other side of the trade.'],
  ['Extra-EU, Intra-EU', 'Trade with countries outside the EU, and between EU countries.'],
  ['Jan–Sep, H1', 'January up to the latest month, compared with the same months a year earlier.'],
  [
    'XX codes',
    'Trade that a country keeps confidential. Eurostat counts it without the exact product.',
  ],
  [
    'Flags',
    'Marks that this app adds to confidential trade: a hidden product or a hidden partner.',
  ],
];

export function Help() {
  return (
    <Page icon={<SectionIcon to="/help" />} title="Help">
      <div className="grid gap-x-12 gap-y-8 xl:grid-cols-2">
        <div className="space-y-8">
          <section aria-labelledby="start">
            <h2 id="start" className="mb-2 text-lg">
              Which section do I need?
            </h2>
            <ul className="max-w-prose list-disc space-y-1.5 pl-5">
              <li>
                <strong>Get data</strong> for figures straight from Eurostat, by HS2, HS4, HS6 or
                CN8, with or without descriptions. You get an Excel or CSV file. Nothing is stored.
              </li>
              <li>
                <strong>Analysis</strong> to plug in such a file and choose what you want to know:
                top partners, market share, growth, one country, prices, a pivot table and more. It
                also has ready-made reports. Everything exports to Excel.
              </li>
              <li>
                <strong>Data explorer</strong> to look something up in the figures that are already
                in the app.
              </li>
              <li>
                <strong>Code browser</strong> to find the code of a product.
              </li>
            </ul>
          </section>
          <section aria-labelledby="limits">
            <h2 id="limits" className="mb-2 text-lg">
              What the data can’t tell you
            </h2>
            <ul className="max-w-prose list-disc space-y-1.5 pl-5">
              <li>
                Only EU countries report to Comext. For the United Kingdom, Switzerland, Norway,
                Iceland, Liechtenstein and Türkiye you see what EU countries declare about their
                trade with them.
              </li>
              <li>Confidential trade is counted, but not under its real product or partner.</li>
              <li>Recent months are often corrected later.</li>
            </ul>
          </section>
          <section aria-labelledby="browser">
            <h2 id="browser" className="mb-2 text-lg">
              Browser
            </h2>
            <p className="max-w-prose">
              Use Chrome or Edge on a computer. Other browsers show the figures, but can’t save your
              workspace. Keep the app open in one tab at a time.
            </p>
          </section>
        </div>
        <section aria-labelledby="words">
          <h2 id="words" className="mb-2 text-lg">
            Words
          </h2>
          <dl className="divide-y divide-line rounded-md border border-line bg-surface">
            {WORDS.map(([word, meaning]) => (
              <div key={word} className="grid grid-cols-[9rem_1fr] gap-4 px-4 py-2">
                <dt className="font-medium">{word}</dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Page>
  );
}
