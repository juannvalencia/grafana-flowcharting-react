import Chartist from 'chartist';
import type { mxCell, TDirectionKeys, TGraphScaleKeys, TGraphSizeKeys, TGraphTypeKeys } from '../types';
import { log } from './globals';
import type { Metric } from './metrics';
import { t } from '../i18n';

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

/**
 * Range of the y axis of the graph. The thresholds close to the data (at most a quarter of its span
 * outside) are included so that their lines can be drawn; the limits set by the user always win.
 */
export function getAxisRange(
  values: number[],
  thresholds: number[],
  low: number | null,
  high: number | null
): { low?: number; high?: number } {
  const out: { low?: number; high?: number } = {};
  if (low !== null) {
    out.low = low;
  }
  if (high !== null) {
    out.high = high;
  }
  const finite = values.filter((v) => typeof v === 'number' && isFinite(v));
  if (finite.length === 0 || thresholds.length === 0) {
    return out;
  }
  let min = finite[0];
  let max = finite[0];
  finite.forEach((v) => {
    min = Math.min(min, v);
    max = Math.max(max, v);
  });
  const span = max - min || Math.abs(max) || 1;
  let lo = min;
  let hi = max;
  thresholds.forEach((th) => {
    if (isFinite(th) && th >= min - span * 0.25 && th <= max + span * 0.25) {
      lo = Math.min(lo, th);
      hi = Math.max(hi, th);
    }
  });
  const pad = (hi - lo) * 0.06;
  if (low === null && lo < min) {
    out.low = lo - pad;
  }
  if (high === null && hi > max) {
    out.high = hi + pad;
  }
  return out;
}

/** Start, middle and end time of a series (null when it has no time axis) */
export function getTimeLabels(
  xs: number[],
  format: ((ms: number, span: number) => string) | null
): string[] | null {
  const times = xs.filter((x) => typeof x === 'number' && isFinite(x));
  if (!format || times.length < 2) {
    return null;
  }
  let first = times[0];
  let last = times[0];
  times.forEach((x) => {
    first = Math.min(first, x);
    last = Math.max(last, x);
  });
  if (last <= first) {
    return null;
  }
  const span = last - first;
  return [first, first + span / 2, last].map((ms) => format(ms, span));
}

/**
 * Reduces a series to about `max` points keeping the shape: each bucket gives its lowest and highest
 * points (in time order), so peaks and valleys are not lost. Series that are short enough are returned as they are.
 */
export function downsample<T extends { y: number }>(points: T[], max: number): T[] {
  if (points.length <= max * 2 || max < 2) {
    return points;
  }
  const buckets = Math.floor(max / 2);
  const size = points.length / buckets;
  const out: T[] = [];
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor(b * size);
    const to = Math.min(points.length, Math.floor((b + 1) * size));
    if (to <= from) {
      continue;
    }
    let lo = from;
    let hi = from;
    for (let i = from + 1; i < to; i++) {
      if (points[i].y < points[lo].y) {
        lo = i;
      }
      if (points[i].y > points[hi].y) {
        hi = i;
      }
    }
    if (lo === hi) {
      out.push(points[lo]);
    } else if (lo < hi) {
      out.push(points[lo], points[hi]);
    } else {
      out.push(points[hi], points[lo]);
    }
  }
  return out;
}

export interface ThresholdLine {
  /** value in the scale of the graph (log10 when the scale is logarithmic) */
  plot: number;
  color: string;
  label: string;
}

export class TooltipHandler {
  checked = false;
  metrics: Set<MetricTooltip> = new Set();
  lastChange: string | undefined;
  /** Chartist charts of the last displayed tooltip (each registers a window resize listener) */
  charts: any[] = [];

  constructor(public mxcell: mxCell) {}

  isChecked(): boolean {
    return this.checked;
  }

  addMetric(): MetricTooltip {
    this.checked = true;
    const metric = new MetricTooltip();
    this.metrics.add(metric);
    return metric;
  }

  updateDate() {
    const d = new Date();
    this.lastChange = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
      d.getMinutes()
    )}:${pad(d.getSeconds())}`;
  }

  detachCharts() {
    this.charts.forEach((c) => {
      try {
        c.detach();
      } catch (e) {
        // ignore
      }
    });
    this.charts = [];
  }

  destroy() {
    this.detachCharts();
    this.metrics.clear();
    if (this.mxcell.GF_tooltipHandler) {
      this.mxcell.GF_tooltipHandler = null;
    }
  }

  /** Builds the tooltip content (called by Graph.getTooltipForCell each time the tooltip is shown) */
  getDiv(parentDiv: HTMLDivElement): HTMLDivElement | null {
    if (!this.checked) {
      return null;
    }
    this.detachCharts();
    const div = document.createElement('div');
    if (parentDiv) {
      parentDiv.appendChild(div);
    }
    if (this.metrics.size > 0) {
      // one metric: the date goes in its footer; several: once at the end
      const single = this.metrics.size === 1;
      this.metrics.forEach((metric) => metric.getDiv(div, this.charts, single ? `${this.lastChange}` : undefined));
      if (!single) {
        const dateDiv = document.createElement('div');
        dateDiv.className = 'tooltip-date tooltip-muted';
        dateDiv.textContent = `${this.lastChange}`;
        div.appendChild(dateDiv);
      }
    }
    return div;
  }
}

export class MetricTooltip {
  color = '#8c8980';
  /** the value takes the color of the state ("Color with state") */
  colored = false;
  graphs: Set<GraphTooltip> = new Set();
  label = '';
  /** name of the series/column, shown under the label when different */
  serie = '';
  /** host of the series (label host of the data source) */
  host = '';
  value = '';
  direction: TDirectionKeys = 'v';
  /** level of the rule (-1: unknown), number of levels and color of the state */
  level = -1;
  levelCount = 0;
  levelColor = '';
  /** statistics of the series, formatted with the unit of the rule */
  avg = '';
  max = '';

  setLabel(label: string): this {
    this.label = label;
    return this;
  }

  setValue(value: string): this {
    this.value = value;
    return this;
  }

  setSerie(serie: string): this {
    this.serie = serie;
    return this;
  }

  setHost(host: string): this {
    this.host = host;
    return this;
  }

  setColor(color: string | null): this {
    if (color !== null) {
      this.color = color;
      this.colored = true;
    }
    return this;
  }

  setDirection(direction: TDirectionKeys): this {
    this.direction = direction;
    return this;
  }

  setLevel(level: number, count: number, color: string): this {
    this.level = level;
    this.levelCount = count;
    this.levelColor = color;
    return this;
  }

  setStats(avg: string, max: string): this {
    this.avg = avg;
    this.max = max;
    return this;
  }

  getDiv(parentDiv: HTMLDivElement, charts: any[] = [], date?: string): HTMLDivElement {
    const div = document.createElement('div');
    div.className = 'tooltip-metric';
    if (this.direction === 'h') {
      div.style.display = 'inline-block';
    }
    parentDiv.appendChild(div);

    // title: state dot + label of the metric
    const headDiv = document.createElement('div');
    headDiv.className = 'tooltip-head';
    if (this.level >= 0 && this.levelColor) {
      const dot = document.createElement('span');
      dot.className = 'tooltip-dot';
      dot.style.background = this.levelColor;
      headDiv.appendChild(dot);
    }
    if (this.label !== undefined) {
      const textDiv = document.createElement('div');
      textDiv.className = 'tooltip-text';
      textDiv.textContent = this.label;
      headDiv.appendChild(textDiv);
    }
    div.appendChild(headDiv);

    // value and level
    const valueRow = document.createElement('div');
    valueRow.className = 'tooltip-valuerow';
    const valueEl = document.createElement('span');
    valueEl.className = 'tooltip-value';
    valueEl.textContent = this.value;
    if (this.colored) {
      valueEl.style.color = this.color;
    }
    valueRow.appendChild(valueEl);
    div.appendChild(valueRow);

    if (this.host) {
      const hostDiv = document.createElement('div');
      hostDiv.className = 'tooltip-host';
      hostDiv.textContent = this.host;
      div.appendChild(hostDiv);
    }
    if (this.serie && this.serie !== this.label) {
      const serieDiv = document.createElement('div');
      serieDiv.className = 'tooltip-serie';
      serieDiv.textContent = this.serie;
      div.appendChild(serieDiv);
    }

    const graphsDiv = document.createElement('div');
    div.appendChild(graphsDiv);
    this.graphs.forEach((graph) => {
      graph.getDiv(graphsDiv);
      if (graph.chart) {
        charts.push(graph.chart);
      }
      const labels = graph.getTimeLabels();
      if (labels) {
        const axisDiv = document.createElement('div');
        axisDiv.className = 'tooltip-axis tooltip-muted';
        labels.forEach((text) => {
          const span = document.createElement('span');
          span.textContent = text;
          axisDiv.appendChild(span);
        });
        graphsDiv.appendChild(axisDiv);
      }
    });

    // footer: statistics of the series and date
    if (this.avg || this.max || date) {
      const foot = document.createElement('div');
      foot.className = 'tooltip-foot tooltip-muted';
      const stats = document.createElement('span');
      stats.textContent = this.avg || this.max ? t('Avg {avg} · Max {max}', { avg: this.avg, max: this.max }) : '';
      foot.appendChild(stats);
      if (date) {
        const dateEl = document.createElement('span');
        dateEl.className = 'tooltip-date';
        dateEl.textContent = date;
        foot.appendChild(dateEl);
      }
      div.appendChild(foot);
    }
    return div;
  }

  addGraph(type: TGraphTypeKeys): GraphTooltip {
    const graph = type === 'line' ? new LineGraphTooltip() : new BarGraphTooltip();
    if (type !== 'line' && type !== 'bar') {
      log.error('Graph type unknow', type);
    }
    this.graphs.add(graph);
    return graph;
  }
}

export abstract class GraphTooltip {
  color = '#8c8980';
  column: string | undefined;
  size: TGraphSizeKeys = '100%';
  metric: Metric | undefined;
  low: number | null = null;
  high: number | null = null;
  scaleType: TGraphScaleKeys = 'linear';
  chart: any;
  /** lines of the thresholds of the rule drawn over the graph (line graphs) */
  thresholds: ThresholdLine[] = [];
  /** text of a time of the axis (null: no time axis) */
  timeFormat: ((ms: number, span: number) => string) | null = null;

  setColumn(column: string): this {
    this.column = column;
    return this;
  }
  setSize(size: TGraphSizeKeys): this {
    this.size = size;
    return this;
  }
  setMetric(metric: Metric): this {
    this.metric = metric;
    return this;
  }
  setScaling(low: number | null, high: number | null): this {
    this.low = low;
    this.high = high;
    return this;
  }
  setScale(type: TGraphScaleKeys): this {
    this.scaleType = type;
    return this;
  }
  setColor(color: string | null): this {
    if (color !== null) {
      this.color = color;
    }
    return this;
  }
  setThresholds(lines: ThresholdLine[]): this {
    this.thresholds = lines;
    return this;
  }
  setTimeFormat(fn: ((ms: number, span: number) => string) | null): this {
    this.timeFormat = fn;
    return this;
  }

  /** start, middle and end time of the series */
  getTimeLabels(): string[] | null {
    return getTimeLabels(
      this.getSeries().map((d: any) => (d && typeof d === 'object' ? d.x : NaN)),
      this.timeFormat
    );
  }

  protected getSeries(): any[] {
    if (!this.metric) {
      return [];
    }
    const data: any[] = this.metric.getData(this.column, this.scaleType === 'log');
    const valid = data.filter((d) => (d && typeof d === 'object' ? d.y !== null && d.y !== undefined && isFinite(d.y) : d !== null));
    // long ranges (7 days...): the graph is a few hundred pixels wide, more points only slow down the drawing
    return valid.length > 0 && typeof valid[0] === 'object' ? downsample(valid, 400) : valid;
  }

  protected createDiv(parentDiv: HTMLDivElement): HTMLDivElement {
    const div = document.createElement('div');
    parentDiv.appendChild(div);
    // fixed height and the whole width (the golden-section ratio of chartist left empty margins)
    div.className = 'ct-chart tooltip-graph';
    div.style.width = this.size !== null ? this.size : '100%';
    return div;
  }

  abstract getDiv(parentDiv: HTMLDivElement): HTMLDivElement;
}

class LineGraphTooltip extends GraphTooltip {
  getDiv(parentDiv: HTMLDivElement): HTMLDivElement {
    const div = this.createDiv(parentDiv);
    const color = this.color;
    const options: any = {
      showPoint: false,
      showLine: true,
      showArea: true,
      fullWidth: true,
      axisX: { showGrid: false, showLabel: false, offset: 0, type: Chartist.AutoScaleAxis },
      axisY: { showGrid: false, showLabel: false, offset: 0 },
      chartPadding: { top: 4, left: 0, right: 0, bottom: 0 },
      width: '100%',
      height: '110px',
    };
    const series = this.getSeries();
    const lines = this.thresholds.filter((th) => isFinite(th.plot));
    const range = getAxisRange(
      series.map((d: any) => (d && typeof d === 'object' ? d.y : d)),
      lines.map((th) => th.plot),
      this.low,
      this.high
    );
    if (range.low !== undefined) {
      options.low = range.low;
    }
    if (range.high !== undefined) {
      options.high = range.high;
    }
    const chart = new Chartist.Line(div, { series: [{ data: series }] } as any, options);
    this.chart = chart;
    chart.on('draw', (data: any) => {
      if (data.type === 'line') {
        data.element.attr({ style: `stroke: ${color}; stroke-width: 1.5px` });
      }
      if (data.type === 'area') {
        data.element.attr({ style: `fill: ${color}` });
      }
    });
    // thresholds of the rule: dashed lines with their value; out of range: an arrow at the edge.
    // Labels never overlap: each one takes the first free place around its line.
    chart.on('created', (ctx: any) => {
      const { chartRect, axisY, svg } = ctx;
      if (!chartRect || !axisY || lines.length === 0) {
        return;
      }
      const top = chartRect.y2;
      const bottom = chartRect.y1;
      const taken: number[] = [];
      const free = (y: number) => y >= top + 9 && y <= bottom - 1 && taken.every((o) => Math.abs(o - y) >= 13);
      const items = lines
        .map((th) => ({ th, y: bottom - axisY.projectValue(th.plot) }))
        .filter((it) => isFinite(it.y))
        .sort((p, q) => p.y - q.y);
      items.forEach(({ th, y }) => {
        const inside = y >= top - 0.5 && y <= bottom + 0.5;
        const g = svg.elem('g', {}, 'fc-threshold');
        let text = th.label;
        let candidates: number[];
        if (inside) {
          g.elem(
            'line',
            { x1: chartRect.x1, x2: chartRect.x2, y1: y, y2: y, stroke: th.color, 'stroke-width': 1, 'stroke-dasharray': '4 3' },
            'fc-threshold-line'
          );
          candidates = [y - 3, y + 11, y - 16, y + 24];
        } else if (y < top) {
          text = `▲ ${th.label}`;
          candidates = [top + 10, top + 23, top + 36];
        } else {
          text = `▼ ${th.label}`;
          candidates = [bottom - 2, bottom - 15, bottom - 28];
        }
        // more places further from the line when the first ones are taken; the least bad one if none is free
        const extra = inside ? [37, -29, 50, -42, 63] : [];
        const all = [...candidates, ...extra.map((d) => y + d)].map((c) => Math.min(Math.max(c, top + 9), bottom - 1));
        const dist = (c: number) => taken.reduce((m, o) => Math.min(m, Math.abs(o - c)), 1e9);
        const at = all.find(free) ?? all.reduce((best, c) => (dist(c) > dist(best) ? c : best), all[0]);
        taken.push(at);
        g.elem('text', { x: chartRect.x2, y: at, 'text-anchor': 'end', fill: th.color }, 'fc-threshold-label').text(text);
      });
    });
    return div;
  }
}

class BarGraphTooltip extends GraphTooltip {
  getDiv(parentDiv: HTMLDivElement): HTMLDivElement {
    const div = this.createDiv(parentDiv);
    const color = this.color;
    const options: any = {
      axisX: { showGrid: false, showLabel: false, offset: 0 },
      axisY: { showGrid: false, showLabel: false, offset: 0 },
      chartPadding: { top: 2, left: 0, right: 0, bottom: 0 },
      width: '100%',
      height: '110px',
    };
    if (this.low !== null) {
      options.low = this.low;
    }
    if (this.high !== null) {
      options.high = this.high;
    }
    const values = this.getSeries().map((d: any) => (d && typeof d === 'object' ? d.y : d));
    const chart = new Chartist.Bar(div, { series: [values] } as any, options);
    this.chart = chart;
    chart.on('draw', (data: any) => {
      if (data.type === 'bar') {
        data.element.attr({ style: `stroke: ${color}` });
      }
    });
    return div;
  }
}
