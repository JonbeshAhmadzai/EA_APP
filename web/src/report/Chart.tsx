import { BarChart, HeatmapChart, LineChart, PieChart, TreemapChart } from 'echarts/charts';
import {
  AriaComponent,
  DataZoomSliderComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { init, use as register, type EChartsCoreOption } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Hash, ZoomIn } from 'lucide-react';
import { useSettings } from '../design/theme';
import { Button } from '../ui/Button';
import {
  canShowFigures,
  canZoom,
  chartHeight,
  chartOption,
  WAY_NAMES,
  waysOf,
  type ChartSpec,
  type Look,
  type Way,
} from './charts';

register([
  AriaComponent,
  BarChart,
  DataZoomSliderComponent,
  GridComponent,
  HeatmapChart,
  LegendComponent,
  LineChart,
  PieChart,
  SVGRenderer,
  TitleComponent,
  TooltipComponent,
  TreemapChart,
  VisualMapComponent,
]);

interface ToggleProps {
  name: string;
  on: boolean;
  change: (on: boolean) => void;
  children: ReactNode;
}
const Toggle = ({ name, on, change, children }: ToggleProps) => (
  <Button
    look="quiet"
    square
    aria-label={name}
    title={name}
    aria-pressed={on}
    className={on ? 'bg-accent-soft' : undefined}
    onClick={() => {
      change(!on);
    }}
  >
    {children}
  </Button>
);

interface Props {
  spec: ChartSpec;
  /** What the chart shows. The table next to it has the same figures. */
  title: string;
  /** Inside a panel that already has a border and a title. */
  bare?: boolean;
  /** Next to the title. It gets the chart as the person sees it, for a picture. */
  action?: (shown: ChartSpec) => ReactNode;
}

export function Chart({ spec: given, title, bare, action }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const theme = useSettings((state) => state.theme);
  const [look, setLook] = useState<Look>({});
  const ways = useMemo(() => (bare ? [] : waysOf(given)), [bare, given]);
  // Another analysis can have other ways.
  const way = look.way && ways.includes(look.way) ? look.way : undefined;
  const spec = useMemo(() => ({ ...given, look: { ...look, way } }), [given, look, way]);
  const figures = !bare && canShowFigures(given, way ?? ways[0]);
  const zoom = !bare && canZoom(given) && way !== 'heatmap';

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
        <span className="min-w-0 pt-1">{title}</span>
        {!bare && (
          <span className="flex shrink-0 items-center gap-1.5 font-normal">
            {ways.length > 1 && (
              <select
                aria-label={`Chart type: ${title}`}
                className="h-7 rounded-md border border-control bg-surface px-1.5 text-sm text-ink"
                value={way ?? ways[0]}
                onChange={(event) => {
                  const next = event.target.value as Way;
                  setLook((old) => ({ ...old, way: next }));
                }}
              >
                {ways.map((one) => (
                  <option key={one} value={one}>
                    {WAY_NAMES[one]}
                  </option>
                ))}
              </select>
            )}
            {figures && (
              <Toggle
                name="Show the figures"
                on={Boolean(look.figures)}
                change={(next) => {
                  setLook((old) => ({ ...old, figures: next }));
                }}
              >
                <Hash aria-hidden />
              </Toggle>
            )}
            {zoom && (
              <Toggle
                name="Zoom into a part of the time"
                on={Boolean(look.zoom)}
                change={(next) => {
                  setLook((old) => ({ ...old, zoom: next }));
                }}
              >
                <ZoomIn aria-hidden />
              </Toggle>
            )}
            {action?.({ ...spec, look: { ...spec.look, zoom: false } })}
          </span>
        )}
      </figcaption>
      <div
        ref={element}
        role="img"
        aria-label={`Chart: ${title}.${bare ? '' : ' The table has the same figures.'}`}
        style={{ height: chartHeight(spec) }}
      />
    </figure>
  );
}
