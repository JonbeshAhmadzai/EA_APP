export type Measure = 'qty_tonnes' | 'value_eur';
/** Charts can show prices too. */
export type ChartMeasure = Measure | 'eur_per_tonne';

const whole = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0, signDisplay: 'negative' });
const percent = new Intl.NumberFormat('en-GB', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'negative',
});

/** The number that people see: tonnes, or € thousand. */
export const shownAmount = (value: number, measure: ChartMeasure) =>
  // eslint-disable-next-line app/no-figures -- a unit, not a calculation
  measure === 'value_eur' ? value / 1000 : value;

/** Tonnes, or € thousand. A dash means that no trade was recorded. */
export function formatAmount(value: number | null, measure: ChartMeasure): string {
  if (value === null) return '–';
  return whole.format(shownAmount(value, measure));
}

export const formatShare = (value: number | null) => (value === null ? '–' : percent.format(value));

/** Blank when there is nothing to compare with. */
export const formatChange = (value: number | null) => (value === null ? '' : percent.format(value));

/** An amount with its unit, for use in a sentence. */
export function withUnit(amount: string, measure: Measure): string {
  return measure === 'value_eur' ? `€${amount} thousand` : `${amount} t`;
}
