import type { Worksheet } from 'exceljs';

/** Sample layout only. These are made-up numbers, not trade data. */
const SAMPLE = [
  { partner: 'Sample A', tonnes: 12500, change: 0.125 },
  { partner: 'Sample B', tonnes: 8300, change: -0.042 },
  { partner: 'Sample C', tonnes: 4100, change: 0.301 },
];

async function chartPng(): Promise<string> {
  const echarts = await import('echarts');
  const host = document.createElement('div');
  const chart = echarts.init(host, null, { renderer: 'canvas', width: 640, height: 320 });
  try {
    chart.setOption({
      animation: false,
      title: { text: 'Sample chart (made-up data)' },
      xAxis: { type: 'category', data: SAMPLE.map((r) => r.partner) },
      yAxis: { type: 'value', name: 'Tonnes' },
      series: [{ type: 'bar', data: SAMPLE.map((r) => r.tonnes) }],
    });
    return chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' });
  } finally {
    chart.dispose();
  }
}

function styleSheet(sheet: Worksheet) {
  sheet.columns = [
    { header: 'Partner', key: 'partner', width: 24 },
    { header: 'Tonnes', key: 'tonnes', width: 14, style: { numFmt: '#,##0' } },
    { header: 'Change %', key: 'change', width: 12, style: { numFmt: '0.0%' } },
  ];
  sheet.addRows(SAMPLE);
  sheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } };
  });
}

export async function buildSampleWorkbook(): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Sample', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }],
  });
  styleSheet(sheet);

  const image = workbook.addImage({ base64: await chartPng(), extension: 'png' });
  // Anchor by both corners: ExcelJS writes an invalid attribute when given a size instead.
  // 10 default columns x 16 default rows is 640 x 320 px, the chart's own proportions.
  sheet.addImage(image, 'E2:N17');

  return new Blob([await workbook.xlsx.writeBuffer()], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
