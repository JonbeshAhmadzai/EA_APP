/* eslint-disable app/no-figures -- sizes of pictures */
/** Charts as pictures, for files. */
import { init, use as register, type EChartsCoreOption } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { HEIGHTS } from '../report/Chart';
import { chartOption, type ChartSpec } from '../report/charts';

register([CanvasRenderer]);

export const WIDTH = 768;
const TITLE = 34;
const SOURCE = 24;
/** Sharp in print too. */
const SCALE = 3;

export const heightOf = (spec: ChartSpec) => TITLE + HEIGHTS[spec.type] + SOURCE;

/** The chart with its title and source, always in the light theme. */
export async function chartImage(title: string, spec: ChartSpec, source: string) {
  await document.fonts.load('600 16px "Archivo Variable"');
  const host = document.createElement('div');
  // Outside the screen, but in the page: the colours come from the style sheet.
  host.className = 'light';
  host.style.cssText = 'position:fixed;left:-9999px;top:0';
  document.body.append(host);
  const style = getComputedStyle(host);
  const token = (name: string) => style.getPropertyValue(`--${name}`).trim();
  const height = HEIGHTS[spec.type];
  const chart = init(host, null, {
    renderer: 'canvas',
    width: WIDTH,
    height,
    devicePixelRatio: SCALE,
  });
  try {
    chart.setOption({ ...chartOption(spec, token), animation: false } as EChartsCoreOption);
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH * SCALE;
    canvas.height = heightOf(spec) * SCALE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser can’t draw pictures');
    context.scale(SCALE, SCALE);
    context.fillStyle = token('surface');
    context.fillRect(0, 0, WIDTH, heightOf(spec));
    context.fillStyle = token('ink');
    context.font = '600 16px "Archivo Variable", Arial';
    context.fillText(title, 8, 23, WIDTH - 16);
    context.drawImage(chart.renderToCanvas({ pixelRatio: SCALE }), 0, TITLE, WIDTH, height);
    context.fillStyle = token('muted');
    context.font = '12px "Archivo Variable", Arial';
    context.fillText(source, 8, TITLE + height + 16, WIDTH - 16);
    return canvas;
  } finally {
    chart.dispose();
    host.remove();
  }
}

export const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('The picture could not be made'));
    }, 'image/png');
  });
