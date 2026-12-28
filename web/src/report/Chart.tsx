import { BarChart, LineChart } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import { init, use as register, type EChartsCoreOption } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { useEffect, useRef, type ReactNode } from 'react';
import { useSettings } from '../design/theme';
import { chartOption, type ChartSpec } from './charts';

register([
  AriaComponent,
  BarChart,
  GridComponent,
  LegendComponent,
  LineChart,
  SVGRenderer,
  TooltipComponent,
]);

export const HEIGHTS: Record<ChartSpec['type'], number> = {
  columns: 410,
  bars: 340,
  lines: 300,
  average: 300,
  shares: 240,
};

interface Props {
  spec: ChartSpec;
  /** What the chart shows. The table next to it has the same figures. */
  title: string;
  /** Inside a panel that already has a border and a title. */
  bare?: boolean;
  /** Next to the title. */
  action?: ReactNode;
}

export function Chart({ spec, title, bare, action }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const theme = useSettings((state) => state.theme);

  useEffect(() => {
    if (!element.current) return;
    const style = getComputedStyle(document.documentElement);
    const token = (name: string) => style.getPropertyValue(`--${name}`).trim();
    const chart = init(element.current, null, { renderer: 'svg' });
    chart.setOption(chartOption(spec, token) as EChartsCoreOption);
    const resize = new ResizeObserver(() => {
      chart.resize();
    });
    resize.observe(element.current);
    return () => {
      resize.disconnect();
      chart.dispose();
    };
  }, [spec, theme]);

  return (
    <figure className={bare ? undefined : 'rounded-md border border-line bg-surface px-3 py-2.5'}>
      <figcaption
        className={
          bare ? 'sr-only' : 'mb-1 flex items-start justify-between gap-2 text-sm font-medium'
        }
      >
        {title}
        {action}
      </figcaption>
      <div
        ref={element}
        role="img"
        aria-label={`Chart: ${title}.${bare ? '' : ' The table has the same figures.'}`}
        style={{ height: HEIGHTS[spec.type] }}
      />
    </figure>
  );
}
