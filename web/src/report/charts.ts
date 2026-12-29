/** Chart definitions. They hold figures from the report's rows, and never calculate any. */
import { formatAmount, formatShare, type ChartMeasure } from '../analysis/format';
import type { Row } from '../analysis/queries';

export interface Series {
  name: string;
  values: (number | null)[];
}

/** How a person can choose to see a chart. */
export type Way =
  'bars' | 'columns' | 'stacked' | 'lines' | 'area' | 'doughnut' | 'treemap' | 'heatmap';
export const WAY_NAMES: Record<Way, string> = {
  bars: 'Bars',
  columns: 'Columns',
  stacked: 'Stacked columns',
  lines: 'Lines',
  area: 'Stacked areas',
  doughnut: 'Doughnut',
  treemap: 'Treemap',
  heatmap: 'Heatmap',
};
export interface Look {
  /** Undefined is the way that the report itself has chosen. */
  way?: Way | undefined;
  /** Writes the figures into the chart. */
  figures?: boolean;
  /** A slider below a long chart. Pictures have none. */
  zoom?: boolean;
}

export type ChartSpec = (
  | {
      type: 'columns' | 'lines';
      measure: ChartMeasure;
      categories: string[];
      series: Series[];
      /** For 'columns': everything that isn't in the categories, in the last series. Only with it, parts of a whole can be drawn. */
      rest?: number | null;
    }
  | {
      type: 'average';
      measure: ChartMeasure;
      categories: string[];
      monthly: Series;
      average: Series;
    }
  | { type: 'shares'; categories: string[]; series: Series[]; rest: Series }
  | { type: 'bars'; measure: ChartMeasure; categories: string[]; values: (number | null)[] }
) & { look?: Look };

const isWhole = (series: Series[]) =>
  series.every(({ values: figures }) => figures.every((figure) => figure === null || figure >= 0));
/** A ring can't have more parts than there are colours. */
const MOST_PARTS = 7;

/** The other ways to draw a chart, the report's own first. Only those that can't be misread for these figures. */
export function waysOf(spec: ChartSpec): Way[] {
  switch (spec.type) {
    case 'columns': {
      // Prices can't be added up, and nothing below 0 can be a part.
      const parts =
        spec.rest !== undefined && spec.measure !== 'eur_per_tonne' && isWhole(spec.series);
      return [
        'bars',
        'columns',
        ...(spec.series.length > 1 ? (['heatmap'] as const) : []),
        ...(parts && spec.categories.length <= MOST_PARTS ? (['doughnut'] as const) : []),
        ...(parts ? (['treemap'] as const) : []),
      ];
    }
    case 'lines': {
      const several = spec.series.length > 1;
      const parts = several && spec.measure !== 'eur_per_tonne' && isWhole(spec.series);
      return [
        'lines',
        ...(several ? [] : (['columns'] as const)),
        ...(parts ? (['stacked', 'area'] as const) : []),
        ...(several ? (['heatmap'] as const) : []),
      ];
    }
    case 'shares':
      return ['bars', 'stacked', 'lines', 'doughnut', 'heatmap'];
    case 'bars':
      return ['bars', 'columns'];
    case 'average':
      return [];
  }
}
/** What can be written into it without covering itself. */
export const canShowFigures = (
  { type, categories, look, ...spec }: ChartSpec,
  way: Way | undefined = look?.way ?? (type === 'lines' ? 'lines' : undefined),
  isCrossed = 'series' in spec && spec.series.length > 1,
) =>
  type !== 'average' &&
  type !== 'bars' &&
  way !== 'doughnut' &&
  way !== 'treemap' &&
  way !== 'heatmap' &&
  way !== 'area' &&
  // Several lines cross each other, and so would their figures.
  !(way === 'lines' && isCrossed) &&
  categories.length <= 12;
const isLong = ({ type, categories }: ChartSpec) =>
  (type === 'lines' || type === 'average') && categories.length > 24;
export const canZoom = isLong;

const number = (value: unknown) => (typeof value === 'number' ? value : null);
export const values = (rows: Row[], column: string) => rows.map((row) => number(row[column]));

const UNITS = { value_eur: '€ thousand', qty_tonnes: 'tonnes', eur_per_tonne: '€ per tonne' };
export const unit = (measure: ChartMeasure) => UNITS[measure];

/** Every series of a chart that has several. */
const seriesIn = (spec: ChartSpec): Series[] =>
  spec.type === 'shares'
    ? // Without others, there is nothing to draw or to name.
      [...spec.series, ...(spec.rest.values.some(Boolean) ? [spec.rest] : [])]
    : spec.type === 'columns' || spec.type === 'lines'
      ? spec.series
      : spec.type === 'bars'
        ? [{ name: unit(spec.measure), values: spec.values }]
        : [];
/** The names along the top and the side of a heatmap: time runs to the right. */
const sidesOf = (spec: ChartSpec): [string[], string[]] => {
  const names = seriesIn(spec).map(({ name }) => name);
  return spec.type === 'columns' ? [names, spec.categories] : [spec.categories, names];
};

/* eslint-disable app/no-figures -- pixels */
/** In pixels. Bars keep their width, so more of them need more room. */
export function chartHeight(spec: ChartSpec): number {
  const { way, zoom } = spec.look ?? {};
  if (way === 'heatmap') {
    const [across, down] = sidesOf(spec);
    return (across.length > 14 ? 90 : 60) + down.length * 30;
  }
  if (way === 'doughnut' || way === 'treemap') return 340;
  if (way && way !== waysOf(spec)[0]) return 340;
  if (zoom && isLong(spec)) return 350;
  switch (spec.type) {
    case 'columns':
      // Figures next to the bars need the height of a line each.
      return (
        80 +
        spec.categories.length *
          (spec.look?.figures ? 10 + spec.series.length * 15 : spec.series.length > 1 ? 33 : 26)
      );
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

  const way = spec.look?.way;
  if (way && way !== waysOf(spec)[0]) return { ...common, ...otherWay(way) };
  const zoom = spec.look?.zoom && isLong(spec) ? { dataZoom: [slider()] } : {};
  const written = (position: string) =>
    spec.look?.figures && canShowFigures(spec) ? { label: figureLabel(position) } : {};

  function figureLabel(position: string) {
    const isShare = spec.type === 'shares';
    return {
      show: true,
      position,
      ...text,
      fontSize: 11,
      color: token('ink'),
      // On a colour, the text needs its own background.
      ...(position === 'inside' && {
        backgroundColor: token('surface'),
        padding: [2, 4],
        borderRadius: 3,
      }),
      formatter: ({ value }: { value: number | null }) =>
        value === null
          ? ''
          : isShare
            ? formatShare(value)
            : formatAmount(value, 'measure' in spec ? spec.measure : 'qty_tonnes'),
    };
  }
  function slider() {
    return {
      type: 'slider',
      height: 22,
      bottom: 6,
      borderColor: token('line'),
      fillerColor: token('accent-soft'),
      handleStyle: { color: token('accent') },
      moveHandleStyle: { color: token('accent') },
      dataBackground: {
        lineStyle: { color: token('control') },
        areaStyle: { color: token('line') },
      },
      textStyle: text,
    };
  }
  /** The same figures, drawn in another way. */
  function otherWay(other: Way): object {
    const all = seriesIn(spec);
    // Periods next to each other have the colours of periods, everything else those of names.
    const colour = (index: number) =>
      spec.type === 'columns'
        ? token(`period-${String(index + 1)}`)
        : spec.type === 'bars'
          ? token('period-2')
          : spec.type === 'shares' && all[index]?.name === spec.rest.name
            ? token('series-rest')
            : series(index);
    const label = spec.look?.figures && canShowFigures(spec, other);
    const axis =
      spec.type === 'shares'
        ? {
            type: 'value',
            axisLabel: { ...text, formatter: (value: number) => formatShare(value) },
            splitLine: { lineStyle: { color: token('line') } },
          }
        : amounts(spec.type === 'average' ? 'qty_tonnes' : spec.measure);
    const last = all.at(-1);
    switch (other) {
      case 'doughnut':
      case 'treemap': {
        // The parts of the newest period.
        const parts =
          spec.type === 'shares'
            ? all.map(({ name, values: figures }) => ({ name, value: figures.at(-1) ?? null }))
            : [
                ...spec.categories.map((name, index) => ({
                  name,
                  value: last?.values[index] ?? null,
                })),
                ...(spec.type === 'columns' && spec.rest
                  ? [{ name: 'All others', value: spec.rest }]
                  : []),
              ];
        const period = spec.type === 'shares' ? (spec.categories.at(-1) ?? '') : (last?.name ?? '');
        const drawn = parts
          .filter(({ value }) => value !== null && value > 0)
          .map(({ name, value }) => ({
            name,
            value,
            itemStyle: {
              color:
                name === 'All others'
                  ? token('series-rest')
                  : other === 'treemap'
                    ? token('period-1')
                    : series(parts.findIndex((part) => part.name === name)),
            },
          }));
        const tooltip = { ...common.tooltip, trigger: 'item', axisPointer: undefined };
        const labelled = ({ name, value }: { name: string; value: number }) =>
          `${name}\n${spec.type === 'shares' ? formatShare(value) : formatAmount(value, 'measure' in spec ? spec.measure : 'qty_tonnes')}`;
        if (other === 'treemap')
          return {
            tooltip,
            legend: { show: false },
            series: [
              {
                type: 'treemap',
                name: period,
                data: drawn,
                roam: false,
                nodeClick: false,
                breadcrumb: { show: false },
                left: 0,
                right: 0,
                top: 26,
                bottom: 0,
                itemStyle: { borderColor: token('surface'), borderWidth: 0, gapWidth: 2 },
                label: { ...text, color: token('ink'), formatter: labelled, overflow: 'truncate' },
              },
            ],
            title: { text: period, textStyle: { ...text, color: token('ink') }, top: 0, left: 0 },
          };
        return {
          tooltip,
          legend: { show: false },
          title: {
            text: period,
            left: 'center',
            top: 'middle',
            textStyle: { ...text, color: token('ink'), fontWeight: 600 },
          },
          series: [
            {
              type: 'pie',
              name: period,
              radius: ['42%', '66%'],
              data: drawn,
              startAngle: 90,
              itemStyle: { borderColor: token('surface'), borderWidth: 2 },
              label: { ...text, color: token('ink'), formatter: labelled },
              labelLine: { lineStyle: { color: token('control') } },
            },
          ],
        };
      }
      case 'heatmap': {
        const [across, down] = sidesOf(spec);
        const turned = spec.type === 'columns';
        const cells = all.flatMap(({ values: figures }, one) =>
          figures.map((figure, two) => [turned ? one : two, turned ? two : one, figure ?? '-']),
        );
        const figures = all.flatMap((one) => one.values).filter((figure) => figure !== null);
        const few = across.length <= 8;
        return {
          legend: { show: false },
          tooltip: { ...common.tooltip, trigger: 'item', axisPointer: undefined },
          grid: { ...grid, top: 6, right: 8 },
          xAxis: { ...names(across), splitArea: { show: false } },
          yAxis: { ...names(down), inverse: true },
          visualMap: {
            show: false,
            min: Math.min(0, ...figures),
            max: Math.max(0, ...figures),
            // With figures in the cells, the darkest must leave them readable.
            inRange: { color: [token('accent-soft'), token(few ? 'period-1' : 'period-3')] },
          },
          series: [
            {
              type: 'heatmap',
              data: cells,
              itemStyle: { borderColor: token('surface'), borderWidth: 2 },
              label: {
                ...text,
                show: few,
                color: token('ink'),
                formatter: ({ value: [, , figure] }: { value: [number, number, number | '-'] }) =>
                  figure === '-'
                    ? ''
                    : spec.type === 'shares'
                      ? formatShare(figure)
                      : formatAmount(figure, 'measure' in spec ? spec.measure : 'qty_tonnes'),
              },
            },
          ],
        };
      }
      default: {
        const isLine = other === 'lines' || other === 'area';
        const isStacked = other === 'stacked' || other === 'area';
        const long = spec.look?.zoom && isLong(spec);
        return {
          grid: { ...grid, top: spec.type === 'shares' ? 76 : 62, ...(long && { bottom: 44 }) },
          legend: all.length > 1 ? common.legend : { show: false },
          ...(long && { dataZoom: [slider()] }),
          xAxis: {
            ...names(spec.categories),
            boundaryGap: !isLine,
            // Names of countries are long. Months can be left out, names can't.
            axisLabel:
              spec.type === 'columns' || spec.type === 'bars'
                ? { ...text, interval: 0, rotate: spec.categories.length > 5 ? 40 : 0 }
                : { ...text, hideOverlap: true },
          },
          yAxis: { ...axis, ...(spec.type === 'shares' && other === 'stacked' && { max: 1 }) },
          series: all.map(({ name, values: data }, index) => ({
            type: isLine ? 'line' : 'bar',
            name,
            data,
            ...(isStacked && { stack: 'all' }),
            ...(other === 'area' && { areaStyle: { opacity: 0.75 } }),
            ...(isLine
              ? {
                  symbol: 'circle',
                  symbolSize: 8,
                  showSymbol: Boolean(label),
                  lineStyle: { width: 2 },
                }
              : {
                  barMaxWidth: 44,
                  itemStyle: isStacked
                    ? { color: colour(index), borderColor: token('surface'), borderWidth: 1 }
                    : { color: colour(index), borderRadius: [2, 2, 0, 0] },
                }),
            color: colour(index),
            ...(label && {
              label: figureLabel(isStacked ? 'inside' : 'top'),
              labelLayout: { hideOverlap: true },
            }),
          })),
        };
      }
    }
  }

  switch (spec.type) {
    case 'columns':
      // Lying bars, so that the names of the partners stay readable in a narrow place.
      return {
        ...common,
        grid: { ...grid, top: 34, right: spec.look?.figures ? 64 : 24 },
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
          ...written('right'),
        })),
      };
    case 'lines':
      return {
        ...common,
        ...zoom,
        grid: { ...grid, ...('dataZoom' in zoom && { bottom: 44 }) },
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
          ...written('top'),
        })),
      };
    case 'average':
      return {
        ...common,
        ...zoom,
        grid: { ...grid, ...('dataZoom' in zoom && { bottom: 44 }) },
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
        series: seriesIn(spec).map(({ name, values: data }, index) => ({
          type: 'bar',
          stack: 'share',
          name,
          data,
          barWidth: 34,
          itemStyle: {
            color: name === spec.rest.name ? token('series-rest') : series(index),
            borderColor: token('surface'),
            borderWidth: 1,
          },
          ...written('inside'),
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
