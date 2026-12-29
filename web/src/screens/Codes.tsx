import { useState } from 'react';
import { countLabel, countries, divisionName, products } from '../data/codes';
import { Segmented, TextField } from '../ui/Field';
import { Badge, Empty } from '../ui/Status';
import { Table } from '../ui/Table';
import { Page } from './Page';
import { SectionIcon } from './SectionIcon';

/** Deeper codes stand further to the right. */
const INDENT: Record<string, string> = { HS4: '0.5rem', HS6: '1rem', CN8: '1.5rem' };
const AREAS: Record<string, string> = { extra_eu: 'Extra-EU', intra_eu: 'Intra-EU' };

export function Codes() {
  const [kind, setKind] = useState<'products' | 'countries'>('products');
  const [search, setSearch] = useState('');
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (text: string) => words.every((word) => text.toLowerCase().includes(word));

  const foundProducts = products.filter(({ code, description, division }) =>
    matches(`${code} ${description} ${divisionName(division)}`),
  );
  const foundCountries = countries.filter(({ code, name }) => matches(`${code} ${name}`));
  const count = kind === 'products' ? foundProducts.length : foundCountries.length;

  return (
    <Page
      icon={<SectionIcon to="/codes" />}
      title="Code browser"
      intro="Every product code and country in the app."
    >
      <div className="mb-3 flex flex-wrap items-end gap-4">
        <TextField
          label="Search by code or word"
          type="search"
          className="w-80"
          placeholder={
            kind === 'products' ? 'For example 7604 or foil' : 'For example TR or Norway'
          }
          value={search}
          onChange={setSearch}
        />
        <Segmented
          label="Show"
          value={kind}
          options={[
            { value: 'products', label: 'Products' },
            { value: 'countries', label: 'Countries' },
          ]}
          onChange={setKind}
        />
        <p className="pb-1.5 text-muted" role="status">
          {countLabel(count)} found
        </p>
      </div>
      {count === 0 ? (
        <Empty title={`Nothing found for “${search}”`}>
          Try fewer letters, or the first digits of a code. The app covers chapters 76 and 8708,
          alumina (281820) and bauxite (2606).
        </Empty>
      ) : kind === 'products' ? (
        <Table
          caption="Products"
          rows={foundProducts}
          rowKey={(product) => product.code}
          columns={[
            {
              header: 'Code',
              cell: ({ code, level }) => (
                <span
                  className="font-medium whitespace-nowrap"
                  style={{ paddingLeft: INDENT[level] }}
                >
                  {code}
                </span>
              ),
            },
            { header: 'Level', cell: ({ level }) => <Badge>{level}</Badge> },
            {
              header: 'Description',
              cell: ({ description, has_trade }) => (
                <>
                  {description}
                  {!has_trade && <span className="text-muted"> (no trade in the app)</span>}
                </>
              ),
            },
            { header: 'Division', cell: ({ division }) => divisionName(division) },
            { header: 'Part of', cell: ({ parent }) => parent },
          ]}
        />
      ) : (
        <Table
          caption="Countries"
          rows={foundCountries}
          rowKey={(country) => country.code}
          columns={[
            { header: 'Code', cell: ({ code }) => <span className="font-medium">{code}</span> },
            { header: 'Name', cell: ({ name }) => name },
            { header: 'Trade area', cell: ({ trade_area }) => AREAS[trade_area] ?? '' },
            {
              header: 'Can be a reporter',
              cell: ({ is_reporter }) => (is_reporter ? 'Yes' : 'No, only a partner'),
            },
          ]}
        />
      )}
    </Page>
  );
}
