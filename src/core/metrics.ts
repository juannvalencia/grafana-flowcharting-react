import { DataFrame, FieldType, getFieldDisplayName, toLegacyResponseData } from '@grafana/data';
import type { TAggregationKeys, TMetricTypeKeys } from '../types';
import { log } from './globals';

/** Shared "graph hover" state of one panel (shared crosshair of the dashboard) */
export class HoverState {
  timestamp: number | undefined = undefined;
  isActive(): boolean {
    return this.timestamp !== undefined;
  }
  set(ts: number | undefined) {
    this.timestamp = ts;
  }
  clear() {
    this.timestamp = undefined;
  }
}

type Point = [number, any];

interface ColumnStats {
  [key: string]: any;
}

/** Statistics computed like Grafana's legacy TimeSeries.getFlotPairs('connected') used by 0.9.0 */
function computeStats(points: Array<[any, any]>, fillStyle = 'connected', valueFirst = false): { pairs: Point[]; stats: ColumnStats } {
  const stats: ColumnStats = {
    total: 0,
    max: -Number.MAX_VALUE,
    min: Number.MAX_VALUE,
    logmin: Number.MAX_VALUE,
    avg: null,
    current: null,
    first: null,
    delta: 0,
    diff: null,
    range: null,
    timeStep: Number.MAX_VALUE,
  };
  const ignoreNulls = fillStyle === 'connected';
  const nullAsZero = fillStyle === 'null as zero';
  const result: Point[] = [];
  let currentTime: any;
  let currentValue: any;
  let nonNulls = 0;
  let previousTime: any;
  let previousValue = 0;
  let previousDeltaUp = true;
  let allIsNull = true;
  let hasValue = false;

  for (let i = 0; i < points.length; i++) {
    // legacy datapoints are [value, time]: read them as they come, without copying the series first
    currentTime = valueFirst ? points[i][1] : points[i][0];
    currentValue = valueFirst ? points[i][0] : points[i][1];
    if (currentValue === undefined) {
      currentValue = null;
    }

    if (previousTime !== undefined) {
      const timeStep = currentTime - previousTime;
      if (timeStep < stats.timeStep) {
        stats.timeStep = timeStep;
      }
    }
    previousTime = currentTime;

    if (currentValue === null) {
      if (ignoreNulls) {
        continue;
      }
      if (nullAsZero) {
        currentValue = 0;
      }
    }

    if (currentValue !== null) {
      hasValue = true;
      if (typeof currentValue === 'number') {
        stats.total += currentValue;
        allIsNull = false;
        nonNulls++;
      }
      if (currentValue > stats.max) {
        stats.max = currentValue;
      }
      if (currentValue < stats.min) {
        stats.min = currentValue;
      }
      if (stats.first === null) {
        stats.first = currentValue;
      } else {
        if (previousValue > currentValue) {
          previousDeltaUp = false;
          if (i === points.length - 1) {
            stats.delta += currentValue;
          }
        } else {
          if (previousDeltaUp) {
            stats.delta += currentValue - previousValue;
          } else {
            stats.delta += currentValue;
          }
          previousDeltaUp = true;
        }
      }
      previousValue = currentValue;
      if (currentValue < stats.logmin && currentValue > 0) {
        stats.logmin = currentValue;
      }
    }
    result.push([currentTime, currentValue]);
  }

  if (stats.max === -Number.MAX_VALUE) {
    stats.max = null;
  }
  if (stats.min === Number.MAX_VALUE) {
    stats.min = null;
  }
  if (result.length && (hasValue || !allIsNull)) {
    stats.avg = nonNulls > 0 ? stats.total / nonNulls : null;
    stats.current = result[result.length - 1][1];
    if (stats.current === null && result.length > 1) {
      stats.current = result[result.length - 2][1];
    }
  }
  if (typeof stats.max === 'number' && typeof stats.min === 'number') {
    stats.range = stats.max - stats.min;
  }
  if (typeof stats.current === 'number' && typeof stats.first === 'number') {
    stats.diff = stats.current - stats.first;
  }
  stats.count = result.length;

  // Custom stats of 0.9.0
  const lg = result.length;
  if (lg > 0) {
    stats.last_time = result[lg - 1][0];
    let idx = lg - 1;
    while (idx >= 0 && (result[idx][1] === null || result[idx][1] === undefined)) {
      idx -= 1;
    }
    stats.current_notnull = idx >= 0 ? result[idx][1] : null;
    stats.first = result[0][1];
    idx = 0;
    while (idx < lg && (result[idx][1] === null || result[idx][1] === undefined)) {
      idx += 1;
    }
    stats.first_notnull = idx < lg ? result[idx][1] : null;
  } else {
    stats.current_notnull = null;
    stats.first_notnull = null;
  }
  return { pairs: result, stats };
}

/** Value of the point at timestamp or of the last point before it */
function findByTime(pairs: Point[], timestamp: number): any {
  const n = pairs.length;
  if (n === 0) {
    return null;
  }
  timestamp = Math.round(timestamp);
  let low = 0;
  let high = n - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const t = Number(pairs[mid][0]);
    if (t <= timestamp) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (found === -1) {
    found = 0;
  }
  return pairs[found][1];
}

export abstract class Metric {
  type: TMetricTypeKeys = 'serie';
  name = '';
  constructor(protected hover?: HoverState) {}
  getName(): string {
    return this.name;
  }
  abstract getValue(aggregator: TAggregationKeys, column?: string): any;
  /** Statistic of the whole series or column, also while the shared crosshair is active */
  abstract getStat(aggregator: TAggregationKeys, column?: string): any;
  abstract getData(column?: string, log?: boolean): Array<{ x: number; y: number }> | any[];
  abstract getColumnsName(): string[];
}

export class Serie extends Metric {
  pairs: Point[] = [];
  stats: ColumnStats = {};
  unit: string | undefined;
  refId: string | undefined;
  /** labels of the value field (e.g. host, item of Zabbix) */
  labels: Record<string, string> = {};

  constructor(legacy: any, hover?: HoverState) {
    super(hover);
    this.type = 'serie';
    this.name = legacy.target;
    this.labels = legacy.labels || {};
    this.unit = legacy.unit;
    this.refId = legacy.refId;
    // legacy datapoints are [value, time]
    const { pairs, stats } = computeStats(legacy.datapoints || [], 'connected', true);
    this.pairs = pairs;
    this.stats = stats;
  }

  getValue(aggregator: TAggregationKeys): any {
    try {
      if (this.hover && this.hover.isActive()) {
        return findByTime(this.pairs, this.hover.timestamp as number);
      }
      const v = this.stats[aggregator];
      return v === undefined ? null : v;
    } catch (error) {
      log.error('datapoint for serie is null', error);
      return null;
    }
  }

  getStat(aggregator: TAggregationKeys): any {
    return this.stats[aggregator] ?? null;
  }

  getData(column = '', logScale = false): Array<{ x: number; y: number }> {
    return this.pairs.map((d) => ({ x: d[0], y: logScale ? Math.log10(d[1]) : d[1] }));
  }

  getColumnsName(): string[] {
    return ['time', 'value'];
  }
}

export class Table extends Metric {
  columnNames: string[] = [];
  timeColumn: string | undefined;
  rows: Array<Record<string, any>> = [];
  stats: Record<string, ColumnStats> = {};

  constructor(legacy: any, hover?: HoverState) {
    super(hover);
    this.type = 'table';
    this.name = legacy.refId;
    const columns: any[] = legacy.columns || [];
    columns.forEach((column) => {
      const text = String(column.text);
      this.columnNames.push(text);
      if (text.toLowerCase() === 'time') {
        // 0.9.0: the last column named "time"
        this.timeColumn = text;
      }
    });
    (legacy.rows || []).forEach((row: any[]) => {
      const datapoint: Record<string, any> = {};
      row.forEach((value, index) => {
        datapoint[this.columnNames[index]] = value;
      });
      this.rows.push(datapoint);
    });
    this.columnNames.forEach((name) => {
      const points: Array<[any, any]> = this.rows.map((r) => [
        this.timeColumn !== undefined ? r[this.timeColumn] : undefined,
        r[name],
      ]);
      const { stats } = computeStats(points);
      // 0.9.0 (Table.getFlotPairs): time of the last row, even when its value is null
      delete stats.last_time;
      if (this.timeColumn !== undefined && points.length > 0 && points[points.length - 1][0]) {
        stats.last_time = points[points.length - 1][0];
      }
      stats.name = name;
      this.stats[name] = stats;
    });
  }

  getValue(aggregator: TAggregationKeys, column: string): any {
    try {
      if (this.hover && this.hover.isActive()) {
        if (this.timeColumn === undefined) {
          return null;
        }
        const timeColumn = this.timeColumn;
        return findByTime(
          this.rows.map((r) => [r[timeColumn], r[column]] as Point),
          this.hover.timestamp as number
        );
      }
      const stats = this.stats[column];
      if (!stats) {
        return null;
      }
      const v = stats[aggregator];
      return v === undefined ? null : v;
    } catch (error) {
      log.error('datapoint for table is null', error);
      return null;
    }
  }

  getStat(aggregator: TAggregationKeys, column: string): any {
    return this.stats[column]?.[aggregator] ?? null;
  }

  getData(column: string): any[] {
    if (this.timeColumn) {
      return this.rows.map((d) => ({ x: d[this.timeColumn as string], y: d[column] }));
    }
    return this.rows.map((d) => d[column]);
  }

  getColumnsName(): string[] {
    return [...this.columnNames];
  }
}

export class MetricHandler {
  tables: Table[] = [];
  series: Serie[] = [];
  metrics: Metric[] = [];

  constructor(private hover?: HoverState) {}

  /** Same conversion the Angular MetricsPanelCtrl applied before emitting 'data-received' */
  initData(frames: DataFrame[]) {
    this.tables = [];
    this.series = [];
    this.metrics = [];
    (frames || []).forEach((frame) => {
      let legacy: any;
      try {
        legacy = toLegacyResponseData(frame);
      } catch (error) {
        log.error('Unable to convert data frame', error);
        return;
      }
      if (legacy.type === 'table') {
        const t = new Table(legacy, this.hover);
        this.tables.push(t);
        this.metrics.push(t);
        // wide time series frame (one time field + several values, e.g. several items in one query):
        // the rules of type "Series" match one series per value field, so also expose them as series
        wideFrameToLegacySeries(frame, frames).forEach((serieLegacy) => {
          const s = new Serie(serieLegacy, this.hover);
          this.series.push(s);
          this.metrics.push(s);
        });
      } else if (legacy.type === 'docs') {
        // raw documents are not supported (same as 0.9.0)
      } else {
        const valueField = frame.fields.find((f) => f.type !== FieldType.time);
        legacy.labels = (valueField && valueField.labels) || {};
        const s = new Serie(legacy, this.hover);
        this.series.push(s);
        this.metrics.push(s);
      }
    });
  }

  getNames(type?: TMetricTypeKeys): string[] {
    if (type === 'serie') {
      return this.series.map((m) => m.getName());
    }
    if (type === 'table') {
      return this.tables.map((m) => m.getName());
    }
    return this.metrics.map((m) => m.getName());
  }

  /** Series names with their labels (shown next to the name when choosing a metric) */
  /** Host names of the series (labels host / hostname / host_name of the data source) */
  static serieHost(labels: Record<string, any> | undefined): string {
    if (!labels) {
      return '';
    }
    const v = labels.host ?? labels.hostname ?? labels.host_name ?? '';
    return String(v);
  }

  /**
   * Suggestions of "Apply to metrics" for a rule: only the series of the host named like the rule
   * when there is one (rule name = host name), else all the series.
   */
  getSerieSuggestionsForHost(host: string): { suggestions: Array<{ value: string; description?: string }>; host: string | null } {
    const all = this.getSerieSuggestions();
    const wanted = (host || '').trim().toLowerCase();
    if (!wanted) {
      return { suggestions: all, host: null };
    }
    const filtered = all.filter((_s, i) => MetricHandler.serieHost(this.series[i].labels).trim().toLowerCase() === wanted);
    return filtered.length > 0 ? { suggestions: filtered, host: host.trim() } : { suggestions: all, host: null };
  }

  /** distinct host names of the series */
  getSerieHosts(): string[] {
    const set = new Set<string>();
    this.series.forEach((s) => {
      const h = MetricHandler.serieHost(s.labels).trim();
      if (h) {
        set.add(h);
      }
    });
    return [...set].sort((a, b) => a.localeCompare(b));
  }

  getSerieSuggestions(): Array<{ value: string; description?: string }> {
    return this.series.map((s) => {
      const labels = Object.entries(s.labels || {})
        .filter(([k]) => k !== 'item' && k !== 'item_key')
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ');
      return { value: s.getName(), description: labels || undefined };
    });
  }

  getMetrics(type?: TMetricTypeKeys): Metric[] {
    if (type === 'serie') {
      return this.series;
    }
    if (type === 'table') {
      return this.tables;
    }
    return this.metrics;
  }

  isTypeOf(type: TMetricTypeKeys): boolean {
    return type === 'serie' ? this.series.length > 0 : this.tables.length > 0;
  }

  getColumnsName(metricName: string, type?: TMetricTypeKeys): string[] {
    let columns: string[] = [];
    this.getMetrics(type)
      .filter((m) => m.getName() === metricName)
      .forEach((m) => {
        columns = columns.concat(m.getColumnsName());
      });
    return columns;
  }
}

function wideFrameToLegacySeries(frame: DataFrame, frames: DataFrame[]): any[] {
  const timeFields = frame.fields.filter((f) => f.type === FieldType.time);
  const valueFields = frame.fields.filter((f) => f.type === FieldType.number);
  if (timeFields.length !== 1 || valueFields.length < 2 || timeFields.length + valueFields.length !== frame.fields.length) {
    return [];
  }
  const time = timeFields[0];
  return valueFields.map((field) => ({
    target: getFieldDisplayName(field, frame, frames),
    datapoints: Array.from({ length: frame.length }, (_x, i) => [field.values[i], time.values[i]]),
    unit: field.config ? field.config.unit : undefined,
    refId: frame.refId,
    meta: frame.meta,
    labels: field.labels || {},
  }));
}

export const __test__ = { computeStats, findByTime };
