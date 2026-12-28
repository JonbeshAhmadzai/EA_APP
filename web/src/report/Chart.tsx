import { BarChart, LineChart } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import { init, use as register, type EChartsCoreOption } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { useEffect, useRef } from 'react';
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

interface Props {
  spec: ChartSpec;
  /** What the chart shows. The table next to it has the same figures. */
  title: string;
}

export function Chart({ spec, title }: Props) {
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
    <figure className="rounded-md border border-line bg-surface px-3 py-2.5">
      <figcaption className="mb-1 text-sm font-medium">{title}</figcaption>
      <div
        ref={element}
        role="img"
        aria-label={`Chart: ${title}. The table has the same figures.`}
        style={{ height: spec.type === 'shares' ? 170 : spec.type === 'bars' ? 320 : 280 }}
      />
    </figure>
  );
}
