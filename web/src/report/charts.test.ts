import { describe, expect, it } from 'vitest';
import { chartOption, waysOf, type Series } from './charts';

interface Changes {
  measure?: 'eur_per_tonne';
  series?: Series[];
  rest?: number | undefined;
}

const partners = (more: Changes = {}) => ({
  type: 'columns' as const,
  measure: 'qty_tonnes' as const,
  categories: ['China', 'Norway'],
  series: [
    { name: '2024', values: [5, 6] },
    { name: '2025', values: [7, 3] },
  ],
  rest: 4,
  ...more,
});

describe('ways to draw a chart', () => {
  it('only offers parts of a whole when there is a whole', () => {
    expect(waysOf(partners())).toEqual(['bars', 'columns', 'heatmap', 'doughnut', 'treemap']);
    const without = ['bars', 'columns', 'heatmap'];
    // Without the others, the largest would look like all of the trade.
    expect(waysOf(partners({ rest: undefined }))).toEqual(without);
    expect(waysOf(partners({ measure: 'eur_per_tonne' }))).toEqual(without);
    expect(waysOf(partners({ series: [{ name: '2024', values: [5, -6] }] }))).toEqual([
      'bars',
      'columns',
    ]);
  });

  it('draws the newest period with everything else in it', () => {
    const option = chartOption({ ...partners(), look: { way: 'doughnut' } }, (name) => name);
    expect(option).toMatchObject({
      title: { text: '2025' },
      series: [
        {
          data: [
            { name: 'China', value: 7 },
            { name: 'Norway', value: 3 },
            { name: 'All others', value: 4 },
          ],
        },
      ],
    });
  });
});
