export type Letter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export interface ReportDefinition {
  letter: Letter;
  /** In the address, and in config/views.yaml. */
  id: string;
  title: string;
  question: string;
  inputs: ('partners' | 'product' | 'partner' | 'heading' | 'top')[];
}

export const reports: ReportDefinition[] = [
  {
    letter: 'A',
    id: 'division_summary',
    title: 'Division summary',
    question: 'Who are the main partners for each product group?',
    inputs: ['partners'],
  },
  {
    letter: 'B',
    id: 'monthly_trend',
    title: 'Monthly trend by partner',
    question: 'How did trade with the main partners develop from month to month?',
    inputs: ['partners', 'product', 'top'],
  },
  {
    letter: 'C',
    id: 'partner_product_detail',
    title: 'Partner and product detail',
    question: 'How does trade in one product with one partner develop?',
    inputs: ['partner', 'product'],
  },
  {
    letter: 'D',
    id: 'cn8_breakdown',
    title: 'CN8 breakdown with market share',
    question: 'Who are the main partners for each detailed product, and what is their share?',
    inputs: ['partners', 'heading'],
  },
  {
    letter: 'E',
    id: 'supplier_destinations',
    title: 'Top EU destinations for a supplier',
    question: 'Which member states trade most with one partner?',
    inputs: ['partner', 'product'],
  },
  {
    letter: 'F',
    id: 'extra_intra',
    title: 'Extra-EU and Intra-EU',
    question: 'How much trade is with the rest of the world, and how much inside the EU?',
    inputs: ['product'],
  },
  {
    letter: 'G',
    id: 'country_focus',
    title: 'Country focus',
    question: 'What does the EU trade with one partner?',
    inputs: ['partner'],
  },
];

export interface Choice {
  reporter: string;
  flow: 'import' | 'export';
  partners: 'extra_eu' | 'intra_eu' | 'all';
  measure: 'qty_tonnes' | 'value_eur';
  product: string;
  partner: string;
  heading: string;
  /** How many partners report B shows. */
  top: (typeof TOP)[number];
}

export const TOP = ['3', '4', '5', '6', '7', '8', '9', '10'] as const;

/** The selection that the prototype has figures for. Flow and measure can both be changed. */
export function example(letter: Letter): Choice {
  return {
    reporter: 'EU27_2020',
    flow: 'import',
    partners: 'extra_eu',
    measure: 'qty_tonnes',
    product: letter === 'C' ? '76042910' : 'extrusions',
    partner: letter === 'E' ? 'TR' : letter === 'G' ? 'NO' : 'CN',
    heading: '7606',
    top: '5',
  };
}

/** Whether the prototype has figures for a choice. */
export function hasFigures({ letter, inputs }: ReportDefinition, choice: Choice): boolean {
  const known = example(letter);
  const used = (['partners', 'product', 'partner', 'heading', 'top'] as const).filter((key) =>
    inputs.includes(key),
  );
  return (
    // Report E is about all member states.
    (letter === 'E' || choice.reporter === known.reporter) &&
    used.every((key) => choice[key] === known[key])
  );
}
