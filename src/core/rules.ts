import chroma from 'chroma-js';
import { dateTimeFormat, formattedValueToString, getValueFormat } from '@grafana/data';
import { cloneDeep, isArray, isFinite, isString, sortBy } from 'lodash';
import {
  RULE_METRIC_KEYS,
  type TColorOnKeys,
  type TEventMapData,
  type TIRuleData,
  type TIRuleMetricData,
  type TIRulesHandlerData,
  type TlinkMapData,
  type TLinkOnKeys,
  type TRangeMapData,
  type TShapeMapData,
  type TStyleColorKeys,
  type TStyleEventElt,
  type TTextMapData,
  type TTextMethodKeys,
  type TTextOnKeys,
  type TValueMapData,
} from '../types';
import { CONSTANTS, log, utils } from './globals';
import type { Metric } from './metrics';
import type { State } from './states';

export interface RuleContext {
  timeZone?: string;
}

/* ------------------------------------------------------------------ */
/* Default data                                                        */
/* ------------------------------------------------------------------ */
export function getDefaultRuleData(): TIRuleData {
  return {
    order: 1,
    pattern: '.*',
    unit: 'short',
    type: 'number',
    metricType: 'serie',
    alias: 'myRule',
    refId: 'A',
    column: 'Time',
    hidden: false,
    aggregation: 'current',
    decimals: 2,
    colors: ['rgba(245, 54, 54, 0.9)', 'rgba(237, 129, 40, 0.89)', 'rgba(50, 172, 45, 0.97)'],
    reduce: true,
    dateFormat: 'YYYY-MM-DD HH:mm:ss',
    thresholds: [50, 80],
    stringThresholds: ['/.*/', '/.*/'],
    invert: false,
    hostOnly: false,
    host: '',
    gradient: false,
    overlayIcon: false,
    tooltip: false,
    tooltipLabel: '',
    tooltipColors: false,
    tooltipOn: 'a',
    tpDirection: 'v',
    tpGraph: false,
    tpGraphSize: '100%',
    tpGraphType: 'line',
    tpGraphLow: null,
    tpGraphHigh: null,
    tpGraphScale: 'linear',
    shapeProp: 'id',
    shapeRegEx: true,
    shapeData: [],
    textProp: 'id',
    textRegEx: true,
    textData: [],
    linkProp: 'id',
    linkRegEx: true,
    linkData: [],
    eventProp: 'id',
    eventRegEx: false,
    eventData: [],
    mappingType: 1,
    valueData: [],
    rangeData: [],
    sanitize: false,
    disabled: false,
    metrics: [],
  };
}

/** Per-metric part of a rule */
export function pickRuleMetric(rule: TIRuleData): TIRuleMetricData {
  const result: Record<string, any> = {};
  RULE_METRIC_KEYS.forEach((k) => {
    result[k] = cloneDeep(rule[k]);
  });
  return result as TIRuleMetricData;
}

/** Default settings of a new metric */
export function getDefaultRuleMetricData(): TIRuleMetricData {
  const data = pickRuleMetric(getDefaultRuleData());
  data.pattern = '';
  return data;
}

/** Metrics of a rule: the main metric (root of the rule) followed by the additional ones */
export function getRuleMetrics(rule: TIRuleData): TIRuleMetricData[] {
  return [pickRuleMetric(rule), ...(rule.metrics || []).map((m) => cloneDeep(m))];
}

/**
 * Rule data of metric n (1 = main): the rule with the settings of that metric.
 * The result has no additional metrics.
 */
export function getRuleMetricView(rule: TIRuleData, n: number): TIRuleData {
  const metrics = rule.metrics || [];
  const metric = n <= 1 ? pickRuleMetric(rule) : metrics[n - 2];
  return { ...rule, ...cloneDeep(metric ?? pickRuleMetric(rule)), metrics: [] };
}

/**
 * Returns the rule with the list of metrics given (first = main metric).
 * remap: new number of the metric referenced by a mapping (0 = all metrics) from its old number.
 */
export function setRuleMetrics(rule: TIRuleData, metrics: TIRuleMetricData[], remap?: (old: number) => number): TIRuleData {
  if (metrics.length === 0) {
    return rule;
  }
  const [main, ...others] = metrics;
  const fix = <T extends { metric: number }>(list: T[]): T[] =>
    remap ? list.map((m) => {
      const metric = remap(Number(m.metric) || 0);
      return metric === m.metric ? m : { ...m, metric };
    }) : list;
  return {
    ...rule,
    ...cloneDeep(main),
    metrics: others.map((m) => cloneDeep(m)),
    shapeData: fix(rule.shapeData),
    textData: fix(rule.textData),
    linkData: fix(rule.linkData),
    eventData: fix(rule.eventData),
  };
}

export const getDefaultShapeData = (): TShapeMapData => ({ pattern: '', hidden: false, metric: 0, style: 'fillColor', colorOn: 'a' });
export const getDefaultTextData = (): TTextMapData => ({
  pattern: '',
  hidden: false,
  metric: 0,
  textReplace: 'content',
  textPattern: '/.*/',
  textOn: 'wmd',
});
export const getDefaultLinkData = (): TlinkMapData => ({
  pattern: '',
  hidden: false,
  metric: 0,
  linkUrl: '',
  linkParams: false,
  linkOn: 'a',
});
export const getDefaultEventData = (): TEventMapData => ({ pattern: '', hidden: false, metric: 0, style: 'shape', eventOn: 0, value: '' });
export const getDefaultValueData = (): TValueMapData => ({ value: undefined, text: undefined, hidden: false });
export const getDefaultRangeData = (): TRangeMapData => ({ from: undefined, to: undefined, text: undefined, hidden: false });

const defined = (v: any) => v !== undefined && v !== null;

/** metric referenced by a mapping: integer >= 0 (0 = all metrics) */
function importMetricRef(obj: any): number {
  const n = Number(obj?.metric);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/* ------------------------------------------------------------------ */
/* Normalisation (port of the import() methods of 0.9.0, including the */
/* conversions of the 0.2 → 0.8 formats)                               */
/* ------------------------------------------------------------------ */
function importShape(obj: any, style?: TStyleColorKeys, colorOn?: TColorOnKeys): TShapeMapData {
  const data = getDefaultShapeData();
  if (defined(obj.pattern)) {
    data.pattern = String(obj.pattern);
  }
  if (defined(obj.hidden)) {
    data.hidden = !!obj.hidden;
  }
  data.metric = importMetricRef(obj);
  if (!!obj.style) {
    data.style = obj.style;
  }
  if (!!obj.colorOn) {
    data.colorOn = obj.colorOn;
  }
  // 0.7.0 : options moved from rule to shape
  if (!!style) {
    data.style = style;
  }
  if (!!colorOn) {
    data.colorOn = colorOn;
  }
  return data;
}

function importText(obj: any, textReplace?: TTextMethodKeys, textPattern?: string, textOn?: TTextOnKeys): TTextMapData {
  const data = getDefaultTextData();
  if (defined(obj.pattern)) {
    data.pattern = String(obj.pattern);
  }
  if (defined(obj.hidden)) {
    data.hidden = !!obj.hidden;
  }
  data.metric = importMetricRef(obj);
  if (!!obj.textReplace) {
    data.textReplace = obj.textReplace;
  }
  if (!!obj.textPattern) {
    data.textPattern = obj.textPattern;
  }
  if (!!obj.textOn) {
    data.textOn = obj.textOn;
  }
  if (!!textReplace) {
    data.textReplace = textReplace;
  }
  if (!!textPattern) {
    data.textPattern = textPattern;
  }
  if (!!textOn) {
    data.textOn = textOn;
  }
  return data;
}

function importLink(obj: any, link: boolean, linkUrl?: string, linkParams?: boolean, linkOn?: TLinkOnKeys): TlinkMapData {
  const data = getDefaultLinkData();
  if (defined(obj.pattern)) {
    data.pattern = String(obj.pattern);
  }
  if (defined(obj.hidden)) {
    data.hidden = !!obj.hidden;
  }
  data.metric = importMetricRef(obj);
  if (!!obj.linkUrl) {
    data.linkUrl = obj.linkUrl;
  }
  if (defined(obj.linkParams)) {
    data.linkParams = !!obj.linkParams;
  }
  if (!!obj.linkOn) {
    data.linkOn = obj.linkOn;
  }
  if (!!linkUrl && link) {
    data.linkUrl = linkUrl;
  }
  if (!!linkParams && link) {
    data.linkParams = linkParams;
  }
  if (!!linkOn) {
    data.linkOn = linkOn;
  }
  return data;
}

function importEvent(obj: any): TEventMapData {
  const data = getDefaultEventData();
  if (defined(obj.pattern)) {
    data.pattern = String(obj.pattern);
  }
  if (defined(obj.hidden)) {
    data.hidden = !!obj.hidden;
  }
  data.metric = importMetricRef(obj);
  if (!!obj.style) {
    data.style = obj.style;
  }
  if (defined(obj.eventOn) && !isNaN(Number(obj.eventOn))) {
    data.eventOn = Number(obj.eventOn);
  }
  if (defined(obj.value)) {
    data.value = String(obj.value);
  }
  return data;
}

function importValueMap(obj: any): TValueMapData {
  return {
    value: defined(obj.value) && obj.value !== '' ? String(obj.value) : undefined,
    text: defined(obj.text) && obj.text !== '' ? String(obj.text) : undefined,
    hidden: !!obj.hidden,
  };
}

function importRangeMap(obj: any): TRangeMapData {
  return {
    from: defined(obj.from) && obj.from !== '' ? String(obj.from) : undefined,
    to: defined(obj.to) && obj.to !== '' ? String(obj.to) : undefined,
    text: defined(obj.text) && obj.text !== '' ? String(obj.text) : undefined,
    hidden: !!obj.hidden,
  };
}

/** Returns a complete, valid rule data object from any saved version */
export function normalizeRuleData(obj: any): TIRuleData {
  const data = getDefaultRuleData();
  if (!obj || typeof obj !== 'object') {
    return data;
  }
  if (!!obj.unit) {
    data.unit = obj.unit;
  }
  if (!!obj.type && ['number', 'string', 'date'].includes(obj.type)) {
    data.type = obj.type;
  }
  if (!!obj.metricType) {
    data.metricType = obj.metricType;
  }
  if (defined(obj.alias)) {
    data.alias = String(obj.alias);
  }
  if (!!obj.refId) {
    data.refId = obj.refId;
  }
  if (defined(obj.column)) {
    data.column = String(obj.column);
  }
  if (!!obj.aggregation) {
    data.aggregation = obj.aggregation;
  }
  // as 0.9.0: an empty/null value falls back to the default (2)
  if (defined(obj.decimals) && obj.decimals !== '' && !isNaN(Number(obj.decimals))) {
    data.decimals = Number(obj.decimals);
  }
  if (isArray(obj.colors) && obj.colors.length > 0) {
    data.colors = obj.colors.slice(0);
  }
  if (defined(obj.order) && !isNaN(Number(obj.order))) {
    data.order = Number(obj.order);
  }
  if (defined(obj.hidden)) {
    data.hidden = !!obj.hidden;
  }
  if (defined(obj.reduce)) {
    data.reduce = !!obj.reduce;
  }
  if (defined(obj.pattern)) {
    data.pattern = String(obj.pattern);
  }
  if (!!obj.dateFormat) {
    data.dateFormat = obj.dateFormat;
  }
  if (isArray(obj.thresholds)) {
    data.thresholds = obj.thresholds.map((x: any) => (typeof x === 'string' ? parseFloat(x) : x));
  }
  if (isArray(obj.stringThresholds)) {
    data.stringThresholds = obj.stringThresholds.slice(0);
  }
  // < 0.5
  if (!!obj.stringWarning) {
    data.stringThresholds[1] = obj.stringWarning;
  }
  if (!!obj.stringCritical) {
    data.stringThresholds[0] = obj.stringCritical;
  }
  const bools: Array<keyof TIRuleData> = [
    'invert',
    'hostOnly',
    'gradient',
    'overlayIcon',
    'tooltip',
    'tooltipColors',
    'tpGraph',
    'shapeRegEx',
    'textRegEx',
    'linkRegEx',
    'eventRegEx',
    'sanitize',
    'disabled',
  ];
  bools.forEach((key) => {
    if (defined(obj[key])) {
      (data as any)[key] = !!obj[key];
    }
  });
  if (typeof obj.host === 'string') {
    data.host = obj.host;
  }
  if (!!obj.tooltipLabel) {
    data.tooltipLabel = obj.tooltipLabel;
  }
  if (!!obj.tooltipOn) {
    data.tooltipOn = obj.tooltipOn;
  }
  if (!!obj.tpDirection) {
    data.tpDirection = obj.tpDirection;
  }
  if (!!obj.tpGraphSize) {
    data.tpGraphSize = obj.tpGraphSize;
  }
  if (!!obj.tpGraphType) {
    data.tpGraphType = obj.tpGraphType;
  }
  if (defined(obj.tpGraphLow) && obj.tpGraphLow !== '' && !isNaN(Number(obj.tpGraphLow))) {
    data.tpGraphLow = Number(obj.tpGraphLow);
  }
  if (defined(obj.tpGraphHigh) && obj.tpGraphHigh !== '' && !isNaN(Number(obj.tpGraphHigh))) {
    data.tpGraphHigh = Number(obj.tpGraphHigh);
  }
  if (!!obj.tpGraphScale) {
    data.tpGraphScale = obj.tpGraphScale;
  }

  // 0.7.0 conversions (options formerly stored on the rule)
  const colorOn: TColorOnKeys | undefined = obj.colorOn || undefined;
  const style: TStyleColorKeys | undefined = obj.style || undefined;
  const link = !!obj.link;
  const linkUrl: string | undefined = obj.linkUrl || undefined;
  const linkParams: boolean | undefined = obj.linkParams || undefined;
  const linkOn: TLinkOnKeys | undefined = obj.linkOn || undefined;
  const textOn: TTextOnKeys | undefined = obj.textOn || undefined;
  const textReplace: TTextMethodKeys | undefined = obj.textReplace || undefined;
  const textPattern: string | undefined = obj.textPattern || undefined;

  // SHAPES (0.2.0 used shapeMaps)
  if (!!obj.shapeProp) {
    data.shapeProp = obj.shapeProp;
  }
  let maps: any[] =
    isArray(obj.shapeMaps) && obj.shapeMaps.length > 0 ? obj.shapeMaps : isArray(obj.shapeData) ? obj.shapeData : [];
  data.shapeData = maps.filter((m) => m && typeof m === 'object').map((m) => importShape(m, style, colorOn));

  // TEXTS
  data.textProp = obj.textProp || 'id';
  maps =
    isArray(obj.shapeMaps) && obj.shapeMaps.length > 0
      ? isArray(obj.textMaps)
        ? obj.textMaps
        : []
      : isArray(obj.textData)
        ? obj.textData
        : [];
  data.textData = maps.filter((m) => m && typeof m === 'object').map((m) => importText(m, textReplace, textPattern, textOn));

  // LINKS
  data.linkProp = obj.linkProp || 'id';
  maps = isArray(obj.linkData) ? obj.linkData : [];
  data.linkData = maps.filter((m) => m && typeof m === 'object').map((m) => importLink(m, link, linkUrl, linkParams, linkOn));

  // EVENTS
  data.eventProp = obj.eventProp || 'id';
  maps = isArray(obj.eventData) ? obj.eventData : [];
  data.eventData = maps.filter((m) => m && typeof m === 'object').map((m) => importEvent(m));

  data.mappingType = Number(obj.mappingType) === 2 ? 2 : 1;
  data.valueData = (isArray(obj.valueData) ? obj.valueData : []).filter((m: any) => m && typeof m === 'object').map(importValueMap);
  data.rangeData = (isArray(obj.rangeData) ? obj.rangeData : []).filter((m: any) => m && typeof m === 'object').map(importRangeMap);

  // additional metrics (1.7.0): same validation as the main metric
  data.metrics = (isArray(obj.metrics) ? obj.metrics : [])
    .filter((m: any) => m && typeof m === 'object' && !isArray(m))
    .map((m: any) => normalizeRuleMetricData(m));
  // a single metric cannot be disabled (the switch exists only with several metrics)
  if (data.metrics.length === 0) {
    data.disabled = false;
  }
  // a mapping on a metric that does not exist applies to all the metrics
  const count = data.metrics.length + 1;
  [data.shapeData, data.textData, data.linkData, data.eventData].forEach((list: Array<{ metric: number }>) =>
    list.forEach((m) => {
      if (m.metric > count) {
        m.metric = 0;
      }
    })
  );
  return data;
}

/** Valid settings of one additional metric from any saved object */
export function normalizeRuleMetricData(obj: any): TIRuleMetricData {
  const { metrics, ...rest } = obj || {};
  const data = pickRuleMetric(normalizeRuleData(rest));
  // normalizeRuleData sees a single-metric rule and clears "disabled": an additional metric keeps it
  data.disabled = !!rest.disabled;
  return data;
}

/** Normalises the rules container (array for < 0.6.0) and sorts by order */
export function normalizeRulesHandlerData(obj: any): TIRulesHandlerData {
  let tmpRules: any[] = [];
  if (isArray(obj)) {
    tmpRules = obj;
  } else if (obj && isArray(obj.rulesData)) {
    tmpRules = obj.rulesData;
  }
  tmpRules = tmpRules.filter((r) => r && typeof r === 'object');
  if (tmpRules.length > 0 && tmpRules[0].order !== undefined) {
    tmpRules = sortBy(tmpRules, (o) => Number(o.order));
  }
  return {
    rulesData: tmpRules.map((r, index) => {
      const d = normalizeRuleData(r);
      d.order = index + 1;
      return d;
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Mapping objects                                                     */
/* ------------------------------------------------------------------ */
export class GFMap<T extends { pattern: string; hidden: boolean }> {
  data: T;
  id: string;
  constructor(data: T) {
    this.data = data;
    this.id = utils.uniqueID();
  }

  match(text: string | null, regex = true): boolean {
    if (text === undefined || text === null || String(text).length === 0) {
      return false;
    }
    return utils.matchString(text, this.data.pattern, regex);
  }

  isHidden(): boolean {
    return !!this.data.hidden;
  }

  getId(): string {
    return this.id;
  }
}

export class ShapeMap extends GFMap<TShapeMapData> {
  toColorize(level: number): boolean {
    if (level === -1) {
      return false;
    }
    if (this.data.colorOn === 'n') {
      return false;
    }
    if (this.data.colorOn === 'a') {
      return true;
    }
    if (this.data.colorOn === 'wc' && level >= 1) {
      return true;
    }
    return false;
  }
}

export class TextMap extends GFMap<TTextMapData> {
  toLabelize(level: number): boolean {
    if (this.data.textOn === 'wmd') {
      return true;
    }
    if (this.data.textOn === 'n') {
      return false;
    }
    if (this.data.textOn === 'wc' && level >= 1) {
      return true;
    }
    if (this.data.textOn === 'co' && level >= 2) {
      return true;
    }
    return false;
  }

  getReplaceText(text: string, formattedValue: string): string {
    if (text === null || text === undefined) {
      text = '';
    }
    if (this.data.textReplace === 'content') {
      return formattedValue;
    }
    if (this.data.textReplace === 'pattern') {
      try {
        const regexVal = utils.stringToJsRegex(this.data.textPattern);
        if (text.toString().match(regexVal)) {
          return text.toString().replace(regexVal, formattedValue);
        }
      } catch (error) {
        log.warn('Invalid text pattern', this.data.textPattern);
      }
      return text;
    }
    if (this.data.textReplace === 'as') {
      return `${text} ${formattedValue}`;
    }
    if (this.data.textReplace === 'anl') {
      return `${text}\n${formattedValue}`;
    }
    return text;
  }
}

export class LinkMap extends GFMap<TlinkMapData> {
  getLink(): string {
    if (this.data.linkParams) {
      return this.data.linkUrl + window.location.search;
    }
    return this.data.linkUrl;
  }

  toLinkable(level: number): boolean {
    if (this.data.linkOn === 'a') {
      return true;
    }
    if (this.data.linkOn === 'wc' && level >= 1) {
      return true;
    }
    return false;
  }
}

export class EventMap extends GFMap<TEventMapData> {
  static methods: TStyleEventElt[] = CONSTANTS.EVENTMETHODS;

  static getDefaultValue(style: string): any {
    const elt = EventMap.methods.find((x) => x.value === style);
    return elt !== undefined ? elt.default : undefined;
  }

  static getPlaceHolder(style: string): string {
    const elt = EventMap.methods.find((x) => x.value === style);
    return elt !== undefined ? elt.placeholder : '';
  }

  toEventable(level: number): boolean {
    return Number(this.data.eventOn) === -1 || level === Number(this.data.eventOn);
  }
}

export class ValueMap {
  constructor(public data: TValueMapData) {}

  match(value: any): boolean {
    if (value === null || value === undefined) {
      return this.data.value === 'null';
    }
    if (!isString(value) && Number(this.data.value) === Number(value)) {
      return true;
    }
    return utils.matchString(value.toString(), this.data.value);
  }

  getFormattedText(value: any): string {
    if (value === null || value === undefined) {
      if (this.data.value === 'null' || this.data.value === 'undefined') {
        return !!this.data.text ? this.data.text : '';
      }
    }
    if (this.match(value)) {
      return !!this.data.text ? this.data.text : '';
    }
    return `${value}`;
  }
}

export class RangeMap {
  constructor(public data: TRangeMapData) {}

  match(value: any): boolean {
    const hasFrom = this.data.from !== undefined && String(this.data.from).length > 0;
    const hasTo = this.data.to !== undefined && String(this.data.to).length > 0;
    if ((typeof value === 'string' && value.length > 0) || typeof value === 'number') {
      const v = Number(value);
      if (hasFrom) {
        if (v >= Number(this.data.from)) {
          return hasTo ? v < Number(this.data.to) : true;
        }
        return false;
      }
      if (hasTo) {
        return v < Number(this.data.to);
      }
      return true;
    }
    return false;
  }

  getFormattedText(value: any): string | undefined {
    if (this.match(value)) {
      return this.data.text;
    }
    return value;
  }
}

/* ------------------------------------------------------------------ */
/* Rule                                                                */
/* ------------------------------------------------------------------ */
export class Rule {
  data: TIRuleData;
  shapeMaps: ShapeMap[];
  textMaps: TextMap[];
  linkMaps: LinkMap[];
  eventMaps: EventMap[];
  valueMaps: ValueMap[];
  rangeMaps: RangeMap[];
  id: string;
  states: Map<string, State> = new Map();
  highestLevel = -1;
  highestColor = '';
  highestFormattedValue = '';
  highestValue: any = undefined;
  execTimes = 0;
  /** number of the metric evaluated by this object (1 = main metric of the rule) */
  metricIndex: number;
  /** additional metrics of the rule (only on the main metric) */
  private extraMetrics: Rule[] = [];

  constructor(
    data: TIRuleData,
    private ctx: RuleContext = {},
    metricIndex = 1
  ) {
    this.data = cloneDeep(data);
    this.metricIndex = metricIndex;
    if (metricIndex === 1) {
      (this.data.metrics || []).forEach((m, i) => {
        const view: TIRuleData = { ...this.data, ...cloneDeep(m), metrics: [] };
        this.extraMetrics.push(new Rule(view, ctx, i + 2));
      });
    }
    this.data.metrics = this.data.metrics || [];
    this.id = utils.uniqueID();
    this.shapeMaps = this.data.shapeData.map((d) => new ShapeMap(d));
    this.textMaps = this.data.textData.map((d) => new TextMap(d));
    this.linkMaps = this.data.linkData.map((d) => new LinkMap(d));
    this.eventMaps = this.data.eventData.map((d) => new EventMap(d));
    this.valueMaps = this.data.valueData.map((d) => new ValueMap(d));
    this.rangeMaps = this.data.rangeData.map((d) => new RangeMap(d));
  }

  getId(): string {
    return this.id;
  }

  getOrder(): number {
    return this.data.order;
  }

  /** the metric is not evaluated: rule hidden or metric disabled */
  isHidden(): boolean {
    return !!this.data.hidden || !!this.data.disabled;
  }

  /** whole rule hidden */
  isRuleHidden(): boolean {
    return !!this.data.hidden;
  }

  /** every metric of the rule, main first */
  getMetricRules(): Rule[] {
    return [this, ...this.extraMetrics];
  }

  /** metric n of the rule (1 = main) */
  getMetricRule(n: number): Rule | undefined {
    return this.getMetricRules()[n - 1];
  }

  countMetrics(): number {
    return this.extraMetrics.length + 1;
  }

  /** a mapping applies to this metric (0 = all the metrics of the rule) */
  usesMapping(map: { data: { metric?: number } }): boolean {
    const m = Number(map.data.metric) || 0;
    return m === 0 || m === this.metricIndex;
  }

  /** Worst result of the metrics of the rule (header of the rule in the editor) */
  getSummary(): { level: number; value: any; formattedValue: string; color: string; time: string } {
    let best: Rule = this;
    let time = 0;
    this.getMetricRules().forEach((r) => {
      time += r.execTimes;
      if (r.highestLevel > best.highestLevel) {
        best = r;
      }
    });
    return {
      level: best.highestLevel,
      value: best.highestValue,
      formattedValue: best.highestFormattedValue,
      color: best.highestColor,
      time: `${Number(time).toFixed(2)} ms`,
    };
  }

  highlightCells() {
    this.states.forEach((state) => state.highlightCell());
  }

  unhighlightCells() {
    this.states.forEach((state) => state.unhighlightCell());
  }

  getShapeMaps() {
    return this.shapeMaps;
  }
  getTextMaps() {
    return this.textMaps;
  }
  getLinkMaps() {
    return this.linkMaps;
  }
  getEventMaps() {
    return this.eventMaps;
  }

  toIconize(level: number): boolean {
    return this.data.overlayIcon === true && level >= 1;
  }

  toTooltipize(level: number): boolean {
    if (this.data.tooltip === false) {
      return false;
    }
    if (this.data.tooltipOn === 'a') {
      return true;
    }
    if (this.data.tooltipOn === 'wc' && level >= 1) {
      return true;
    }
    return false;
  }

  /** host of the series used by the rule (lower case), '' = all hosts */
  getHostFilter(): string {
    const host = (this.data.host || '').trim();
    if (host) {
      return host.toLowerCase();
    }
    return this.data.hostOnly ? (this.data.alias || '').trim().toLowerCase() : '';
  }

  matchMetric(metric: Metric): boolean {
    if (this.data.metricType === 'serie' && metric.type === 'serie') {
      const wanted = this.getHostFilter();
      if (wanted) {
        // several hosts give series with the same name (Zabbix): keep those of the host of the rule
        const labels: Record<string, any> = (metric as any).labels || {};
        const host = String(labels.host ?? labels.hostname ?? labels.host_name ?? '').trim().toLowerCase();
        if (host !== wanted) {
          return false;
        }
      }
      return utils.matchString(metric.getName(), this.data.pattern);
    }
    if (this.data.metricType === 'table' && metric.type === 'table') {
      return metric.getName() === this.data.refId;
    }
    return false;
  }

  matchShape(name: string | null): boolean {
    return this.shapeMaps.some((m) => m.match(name, this.data.shapeRegEx));
  }

  // In 0.9.0 the text/link/event lookups ignored the "regular expression" switch when
  // collecting the states of a rule; kept as is (the switch is honoured when applying).
  matchText(name: string | null): boolean {
    return this.textMaps.some((m) => m.match(name));
  }

  matchLink(name: string | null): boolean {
    return this.linkMaps.some((m) => m.match(name));
  }

  matchEvent(name: string | null): boolean {
    return this.eventMaps.some((m) => m.match(name));
  }

  getExectedTime(): string {
    return `${Number(this.execTimes).toFixed(2)} ms`;
  }

  getColorForValue(value: any): string {
    if (!this.data.gradient || this.data.type !== 'number') {
      return this.getColorForLevel(this.getThresholdLevel(value));
    }
    const thresholds = this.data.thresholds;
    const colors = this.data.colors;
    const l = thresholds.length;
    if (thresholds === undefined || l === 0) {
      return colors[0];
    }
    let cursor = 0;
    for (let index = 0; index < l; index++) {
      if (value < thresholds[index]) {
        break;
      }
      cursor = index;
    }
    if (cursor === 0 && value <= thresholds[0]) {
      return colors[0];
    }
    if (cursor === l - 1) {
      return colors[cursor + 1];
    }
    const absoluteDistance = thresholds[cursor + 1] - thresholds[cursor];
    const valueDistanceFromMin = value - thresholds[cursor];
    const ratio = valueDistanceFromMin / absoluteDistance;
    let color = colors[cursor + 1];
    try {
      color = chroma
        .scale([colors[cursor + 1], colors[cursor + 2]])
        .mode('lrgb')(ratio)
        .hex();
    } catch (error) {
      color = colors[cursor + 1];
    }
    return color;
  }

  getColorForLevel(level: number): string {
    const colors = this.data.colors;
    if (level < 0) {
      return colors[0];
    }
    let l = level;
    if (!this.data.invert) {
      l = colors.length - 1 - level;
    }
    if (colors[l] !== undefined) {
      return colors[l];
    }
    return colors[0];
  }

  /** Level reached after crossing each numeric threshold, with its color (for the lines of the tooltip graph) */
  getThresholdLines(): Array<{ value: number; level: number; color: string }> {
    if (this.data.type !== 'number') {
      return [];
    }
    const count = this.data.colors.length;
    const out: Array<{ value: number; level: number; color: string }> = [];
    (this.data.thresholds || []).forEach((value, index) => {
      if (!isFinite(value)) {
        return;
      }
      const crossed = index + 1;
      const level = this.data.invert ? crossed : count - 1 - crossed;
      out.push({ value, level, color: this.getColorForLevel(level) });
    });
    return out;
  }

  /** Time formatted with the time zone of the dashboard */
  formatTime(ms: number, format: string): string {
    try {
      return dateTimeFormat(ms, { format, timeZone: this.ctx.timeZone });
    } catch (error) {
      return String(ms);
    }
  }

  getThresholdLevel(value: any): number {
    if (this.data.type === 'number') {
      let thresholdLevel = 0;
      const thresholds = this.data.thresholds;
      if (thresholds === undefined || thresholds.length === 0) {
        return 0;
      }
      for (let index = 0; index < thresholds.length; index++) {
        if (value < thresholds[index]) {
          break;
        }
        thresholdLevel = index + 1;
      }
      if (!this.data.invert) {
        thresholdLevel = this.data.colors.length - 1 - thresholdLevel;
      }
      return thresholdLevel;
    }
    if (this.data.type === 'string') {
      let thresholdLevel = 0;
      const formatedValue = this.getFormattedValue(value);
      const thresholds = this.data.stringThresholds;
      if (thresholds === undefined || thresholds.length === 0) {
        return 0;
      }
      for (let index = 0; index < thresholds.length; index++) {
        const t = thresholds[index];
        if (utils.matchString(value, t) || utils.matchString(formatedValue, t)) {
          thresholdLevel = index + 1;
          break;
        }
      }
      if (!this.data.invert) {
        thresholdLevel = this.data.colors.length - 1 - thresholdLevel;
      }
      return thresholdLevel;
    }
    return 0;
  }

  getValueForMetric(metric: Metric): any {
    if (this.matchMetric(metric)) {
      try {
        return metric.getValue(this.data.aggregation, this.data.column);
      } catch (error) {
        log.error('datapoint for metric is null', error);
        return null;
      }
    }
    return '-';
  }

  getFormattedValue(value: any): string {
    if (this.data.type === 'number') {
      if (!isFinite(value)) {
        return 'null';
      }
      try {
        const decimals = typeof this.data.decimals === 'number' ? this.data.decimals : undefined;
        return formattedValueToString(getValueFormat(this.data.unit || 'none')(value, decimals));
      } catch (error) {
        log.warn('Unable to format value', value, this.data.unit, error);
        return String(value);
      }
    }
    if (this.data.type === 'string') {
      if (value === null || value === void 0) {
        value = 'null';
      }
      if (isArray(value)) {
        value = value.join(', ');
      }
      const mappingType = this.data.mappingType || 0;
      if (mappingType === 1) {
        for (const map of this.valueMaps) {
          if (map.match(value)) {
            return map.getFormattedText(value);
          }
        }
        return value.toString();
      }
      if (mappingType === 2) {
        for (const map of this.rangeMaps) {
          if (map.match(value)) {
            return String(map.getFormattedText(value));
          }
        }
        return value.toString();
      }
      return value.toString();
    }
    if (this.data.type === 'date') {
      if (value === undefined || value === null) {
        return '-';
      }
      if (isArray(value)) {
        value = value[0];
      }
      try {
        return dateTimeFormat(value, { format: this.data.dateFormat, timeZone: this.ctx.timeZone });
      } catch (error) {
        return String(value);
      }
    }
    return value;
  }
}

/* ------------------------------------------------------------------ */
/* RulesHandler                                                        */
/* ------------------------------------------------------------------ */
export class RulesHandler {
  rules: Rule[] = [];

  constructor(data: TIRulesHandlerData, ctx: RuleContext = {}) {
    this.rules = data.rulesData.map((d) => new Rule(d, ctx));
  }

  getRules(): Rule[] {
    return this.rules;
  }

  getRule(index: number): Rule {
    return this.rules[index];
  }

  countRules(): number {
    return this.rules.length;
  }
}
