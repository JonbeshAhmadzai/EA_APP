/** Chart definitions. They hold figures from the report's rows, and never calculate any. */
import { formatAmount, formatShare, type ChartMeasure } from '../analysis/format';
import type { Row } from '../analysis/queries';

export interface Series {
  name: string;
  values: (number | null)[];
}

export type ChartSpec =
  | { type: 'columns' | 'lines'; measure: ChartMeasure; categories: string[]; series: Series[] }
  | {
      type: 'average';
      measure: ChartMeasure;
      categories: string[];
      monthly: Series;
      average: Series;
    }
  | { type: 'shares'; categories: string[]; series: Series[]; rest: Series }
  | { type: 'bars'; measure: ChartMeasure; categories: string[]; values: (number | null)[] };

const number = (value: unknown) => (typeof value === 'number' ? value : null);
export const values = (rows: Row[], column: string) => rows.map((row) => number(row[column]));

const UNITS = { value_eur: '€ thousand', qty_tonnes: 'tonnes', eur_per_tonne: '€ per tonne' };
export const unit = (measure: ChartMeasure) => UNITS[measure];

/* eslint-disable app/no-figures -- pixels */
/** In pixels. Bars keep their width, so more of them need more room. */
export function chartHeight(spec: ChartSpec): number {
  switch (spec.type) {
    case 'columns':
      return 80 + spec.categories.length * (spec.series.length > 1 ? 33 : 26);
    case 'bars':
      return Math.max(Math.min(60 + spec.categories.length * 28, 340), spec.categories.length * 24);
    case 'shares':
      return Math.max(240, 110 + spec.categories.length * 40);
    default:
      return 300;
  }
}
/* eslint-enable app/no-figures */

/** The ECharts options for a chart, in the colours of the current theme. */
export function chartOption(spec: ChartSpec, token: (name: string) => string): object {
  const text = { color: token('muted'), fontFamily: 'Archivo Variable, Arial', fontSize: 12 };
  const show =
    spec.type === 'shares'
      ? (value: number | null) => formatShare(value)
      : (value: number | null) => `${formatAmount(value, spec.measure)} ${unit(spec.measure)}`;
  const common = {
    animation: false,
    textStyle: text,
    aria: { enabled: false },
    legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 8, textStyle: text },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: spec.type === 'lines' ? 'line' : 'shadow' },
      backgroundColor: token('surface'),
      borderColor: token('line'),
      textStyle: { ...text, color: token('ink') },
      valueFormatter: (value: unknown) => show(number(value)),
      confine: true,
    },
  };
  const amounts = (measure: ChartMeasure) => ({
    type: 'value',
    name: unit(measure),
    nameTextStyle: { ...text, align: 'left' },
    nameGap: 10,
    axisLabel: {
      ...text,
      hideOverlap: true,
      formatter: (value: number) => formatAmount(value, measure),
    },
    splitLine: { lineStyle: { color: token('line') } },
  });
  const names = (data: string[]) => ({
    type: 'category',
    data,
    axisLabel: { ...text, hideOverlap: true },
    axisLine: { lineStyle: { color: token('control') } },
    axisTick: { show: false },
  });
  // Half a month name fits at the right.
  const grid = { left: 4, right: 30, top: 58, bottom: 4, containLabel: true };
  const series = (n: number) => token(`series-${String(n + 1)}`);

  switch (spec.type) {
    case 'columns':
      // Lying bars, so that the names of the partners stay readable in a narrow place.
      return {
        ...common,
        grid: { ...grid, top: 34, right: 24 },
        xAxis: { ...amounts(spec.measure), name: undefined, splitNumber: 3 },
        yAxis: { ...names(spec.categories), inverse: true },
        series: spec.series.map(({ name, values: data }, index) => ({
          type: 'bar',
          name,
          data,
          barGap: '8%',
          barCategoryGap: '28%',
          itemStyle: {
            color: token(`period-${String(index + 1)}`),
            borderRadius: [0, 2, 2, 0],
          },
        })),
      };
    case 'lines':
      return {
        ...common,
        grid,
        xAxis: { ...names(spec.categories), boundaryGap: false },
        yAxis: amounts(spec.measure),
        series: spec.series.map(({ name, values: data }, index) => ({
          type: 'line',
          name,
          data,
          symbol: 'circle',
          symbolSize: 8,
          showSymbol: false,
          lineStyle: { width: 2 },
          color: series(index),
        })),
      };
    case 'average':
      return {
        ...common,
        grid,
        xAxis: names(spec.categories),
        yAxis: amounts(spec.measure),
        series: [
          {
            type: 'bar',
            name: spec.monthly.name,
            data: spec.monthly.values,
            itemStyle: { color: token('period-1'), borderRadius: [2, 2, 0, 0] },
          },
          {
            type: 'line',
            name: spec.average.name,
            data: spec.average.values,
            showSymbol: false,
            lineStyle: { width: 2 },
            color: token('series-3'),
          },
        ],
      };
    case 'shares':
      return {
        ...common,
        // Up to eight names, on three lines in a narrow place.
        grid: { ...grid, top: 76 },
        xAxis: {
          type: 'value',
          max: 1,
          // eslint-disable-next-line app/no-figures -- a label along the axis
          axisLabel: { ...text, formatter: (value: number) => `${String(value * 100)}%` },
          splitLine: { show: false },
        },
        yAxis: { ...names(spec.categories), inverse: true },
        series: [...spec.series, spec.rest].map(({ name, values: data }, index, all) => ({
          type: 'bar',
          stack: 'share',
          name,
          data,
          barWidth: 34,
          itemStyle: {
            color: index === all.length - 1 ? token('series-rest') : series(index),
            borderColor: token('surface'),
            borderWidth: 1,
          },
        })),
      };
    case 'bars':
      return {
        ...common,
        legend: { show: false },
        grid: { ...grid, top: 6, right: 64 },
        xAxis: { type: 'value', show: false },
        yAxis: { ...names(spec.categories), inverse: true },
        series: [
          {
            type: 'bar',
            name: unit(spec.measure),
            data: spec.values,
            barMaxWidth: 18,
            itemStyle: { color: token('period-2'), borderRadius: [0, 3, 3, 0] },
            label: {
              show: true,
              position: 'right',
              ...text,
              color: token('ink'),
              formatter: ({ value }: { value: number | null }) => formatAmount(value, spec.measure),
            },
          },
        ],
      };
  }
}
