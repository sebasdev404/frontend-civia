import { jsPDF } from 'jspdf';
import { type AnalyticsOverview, metric, snapshotDate } from './analytics';
import { type ReportChart, reportGroups, reportOverview } from './analytics-report';
import { APP_NAME } from './brand';

const ink = '#152538';
const muted = '#4d6074';
const navy = '#132842';
const line = '#dce5ee';
const surface = '#f2f6fa';
const accents = { blue: '#3165b2', teal: '#08766b', amber: '#a96313', violet: '#7052a4' };
const margin = 14;
const contentWidth = 182;

export function createAnalyticsReportPdf(data: AnalyticsOverview) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const overview = reportOverview(data);
  const pageHeight = doc.internal.pageSize.getHeight();
  const bottom = pageHeight - 17;
  doc.setProperties({ title: `${APP_NAME} - Informe de indicadores`, author: APP_NAME });

  const font = (size: number, color = ink, weight = 'normal') => {
    doc.setFont('helvetica', weight);
    doc.setFontSize(size);
    doc.setTextColor(color);
  };
  const wrap = (value: string, width: number): string[] => doc.splitTextToSize(value, width);

  function header(title: string, compact = false) {
    doc.setFillColor(navy);
    doc.rect(0, 0, 210, compact ? 31 : 39, 'F');
    font(9, '#abded5', 'bold');
    doc.text(APP_NAME, margin, compact ? 8 : 11);
    font(compact ? 17 : 22, '#ffffff', 'bold');
    doc.text(title, margin, compact ? 18 : 23);
    font(9, '#dce8f3');
    doc.text(overview.period, margin, compact ? 25 : 32);
  }

  function chartNote(chart: ReportChart, width: number) {
    font(8, muted);
    const total = chart.total == null ? 'No disponible' : metric(chart.total);
    return [...wrap(`${chart.totalLabel} · ${total}`, width - 10), ...wrap(chart.note, width - 10)];
  }

  function drawChart(chart: ReportChart, x: number, y: number, width: number, height: number) {
    doc.setDrawColor(line);
    doc.roundedRect(x, y, width, height, 2.5, 2.5);
    font(10, ink, 'bold');
    doc.text(chart.title, x + 5, y + 7);
    const note = chartNote(chart, width);
    doc.text(note, x + 5, y + 12, { lineHeightFactor: 1.25 });
    let rowY = y + 15 + note.length * 3.4;
    const max = Math.max(1, ...chart.rows.map(row => row.value));
    if (!chart.rows.length) doc.text('Sin datos para el período.', x + 5, rowY);
    for (const row of chart.rows) {
      font(8, ink);
      const label = doc.getTextWidth(row.label) > 34 ? `${wrap(row.label, 31)[0]}...` : row.label;
      doc.text(label, x + 5, rowY);
      doc.setFillColor(surface);
      doc.rect(x + 41, rowY - 2.1, width - 60, 2.2, 'F');
      if (row.value > 0) {
        doc.setFillColor(accents[chart.color]);
        doc.rect(x + 41, rowY - 2.1, (width - 60) * (row.value / max), 2.2, 'F');
      }
      font(8, ink, 'bold');
      doc.text(metric(row.value), x + width - 5, rowY, { align: 'right' });
      rowY += 5.3;
    }
  }

  header('Informe de indicadores');
  font(9, muted);
  doc.text(`Consulta: ${snapshotDate(data.generated_at)}  |  Hora de Colombia`, margin, 48);
  const cardWidth = (contentWidth - 12) / 4;
  overview.cards.forEach((card, index) => {
    const x = margin + index * (cardWidth + 4);
    doc.setFillColor(surface);
    doc.roundedRect(x, 55, cardWidth, 35, 2.5, 2.5, 'F');
    doc.setFillColor(accents[card.color]);
    doc.rect(x + 4, 60, 7, 1, 'F');
    font(15, ink, 'bold');
    doc.text(metric(card.value), x + 4, 69);
    font(8, ink, 'bold');
    doc.text(wrap(card.label, cardWidth - 8), x + 4, 75);
    font(7, muted);
    doc.text(wrap(card.note, cardWidth - 8), x + 4, 83);
  });

  const chartWidth = (contentWidth - 5) / 2;
  font(8, muted);
  doc.text('Cada gráfico usa como referencia su valor más alto.', margin, 97);
  let y = 102;
  for (let index = 0; index < overview.charts.length; index += 2) {
    const pair = overview.charts.slice(index, index + 2);
    const height = Math.max(...pair.map(chart => 18 + chartNote(chart, chartWidth).length * 3.4 + Math.max(1, chart.rows.length) * 5.3));
    pair.forEach((chart, column) => drawChart(chart, margin + column * (chartWidth + 5), y, chartWidth, height));
    y += height + 5;
  }

  function detailPage() {
    doc.addPage();
    header('Datos y definiciones', true);
    y = 39;
  }

  function sectionHeader(title: string) {
    doc.setFillColor(surface);
    doc.rect(margin, y, contentWidth, 8, 'F');
    font(9, ink, 'bold');
    doc.text(title, margin + 3, y + 5.2);
    doc.text('Valor', margin + contentWidth - 3, y + 5.2, { align: 'right' });
    y += 8;
  }

  detailPage();
  for (const group of reportGroups(data)) {
    let startsSection = true;
    for (const row of group.rows) {
      font(9, ink, 'bold');
      const label = wrap(row.label, 127);
      const value = wrap(typeof row.value === 'number' ? metric(row.value) : row.value, 43);
      font(8, muted);
      const note = row.note ? wrap(row.note, 127) : [];
      const height = Math.max(label.length * 4 + note.length * 3.6, value.length * 4) + 3.5;
      if (y + height + (startsSection ? 8 : 0) > bottom) {
        detailPage();
        startsSection = true;
      }
      if (startsSection) sectionHeader(group.title);
      startsSection = false;
      font(9, ink, 'bold');
      doc.text(label, margin + 3, y + 3.8, { lineHeightFactor: 1.25 });
      doc.text(value, margin + contentWidth - 3, y + 3.8, { align: 'right', lineHeightFactor: 1.25 });
      if (note.length) {
        font(8, muted);
        doc.text(note, margin + 3, y + 3.8 + label.length * 4, { lineHeightFactor: 1.25 });
      }
      y += height;
      doc.setDrawColor(line);
      doc.line(margin, y, margin + contentWidth, y);
    }
    y += 5;
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    font(8, muted);
    doc.text(APP_NAME, margin, pageHeight - 9);
    doc.text(`${page} de ${pages}`, margin + contentWidth, pageHeight - 9, { align: 'right' });
  }
  return doc;
}
