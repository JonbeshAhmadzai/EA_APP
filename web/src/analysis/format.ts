export type Measure = 'qty_tonnes' | 'value_eur';

const whole = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0, signDisplay: 'negative' });
const percent = new Intl.NumberFormat('en-GB', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'negative',
});

/** Tonnes, or € thousand. A dash means that no trade was recorded. */
export function formatAmount(value: number | null, measure: Measure): string {
  if (value === null) return '–';
  return whole.format(measure === 'value_eur' ? value / 1000 : value);
}

export const formatShare = (value: number | null) => (value === null ? '–' : percent.format(value));

/** Blank when there is nothing to compare with. */
export const formatChange = (value: number | null) => (value === null ? '' : percent.format(value));

/** An amount with its unit, for use in a sentence. */
export function withUnit(amount: string, measure: Measure): string {
  return measure === 'value_eur' ? `€${amount} thousand` : `${amount} t`;
}
