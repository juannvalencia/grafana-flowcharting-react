import chroma from 'chroma-js';
import { cloneDeep } from 'lodash';
import type { TIRuleData } from '../types';
import { CONSTANTS } from '../core/globals';
import {
  getDefaultEventData,
  getDefaultRuleData,
  getDefaultRuleMetricData,
  getDefaultShapeData,
  getDefaultTextData,
  getRuleMetrics,
  pickRuleMetric,
  setRuleMetrics,
} from '../core/rules';

/** Pure (immutable) operations on the rules list, ported from RulesHandler / Rule of 0.9.0 */

export function renumber(rules: TIRuleData[]): TIRuleData[] {
  return rules.map((r, i) => (r.order === i + 1 ? r : { ...r, order: i + 1 }));
}

export function addRule(rules: TIRuleData[], pattern = '/.*/'): TIRuleData[] {
  const rule = getDefaultRuleData();
  rule.pattern = pattern;
  rule.reduce = false;
  return renumber([...rules, rule]);
}

export function removeRule(rules: TIRuleData[], index: number): TIRuleData[] {
  return renumber(rules.filter((_, i) => i !== index));
}

export function cloneRule(rules: TIRuleData[], index: number): TIRuleData[] {
  const copy = cloneDeep(rules[index]);
  copy.alias = `Copy of ${copy.alias}`;
  copy.reduce = false;
  const result = [...rules];
  result.splice(index, 0, copy);
  return renumber(result);
}

export function moveRule(rules: TIRuleData[], index: number, up: boolean): TIRuleData[] {
  const target = up ? index - 1 : index + 1;
  if (target < 0 || target >= rules.length) {
    return rules;
  }
  const result = [...rules];
  [result[index], result[target]] = [result[target], result[index]];
  return renumber(result);
}

/** Rule.addColor(): inserts a color (and a threshold) after index */
export function addColor(rule: TIRuleData, index: number): TIRuleData {
  const thresholds = [...rule.thresholds];
  const stringThresholds = [...rule.stringThresholds];
  const colors = [...rule.colors];
  const colorStart = colors[index];
  let color: string;
  let value: any;
  if (index !== colors.length - 1) {
    try {
      color = chroma.scale([colorStart, colors[index + 1]]).mode('lrgb')(0.5).hex();
    } catch (error) {
      color = colorStart;
    }
    if (rule.type === 'number') {
      if (index === 0) {
        value = thresholds.length > 0 ? thresholds[0] : 0;
      } else {
        const absoluteDistance = thresholds[index] - thresholds[index - 1];
        value = absoluteDistance / 2 + thresholds[index - 1];
      }
    } else {
      value = index === 0 ? stringThresholds[0] ?? '/.*/' : stringThresholds[index - 1];
    }
  } else {
    color = colorStart;
    if (rule.type === 'number') {
      value = thresholds.length > 0 ? thresholds[thresholds.length - 1] : 0;
    } else {
      value = stringThresholds.length > 0 ? stringThresholds[stringThresholds.length - 1] : '/.*/';
    }
  }
  colors.splice(index + 1, 0, color);
  if (rule.type === 'number') {
    thresholds.splice(index, 0, Number(value));
  } else if (rule.type === 'string') {
    stringThresholds.splice(index, 0, value);
  }
  return { ...rule, colors, thresholds, stringThresholds };
}

/** Rule.removeColor() */
export function removeColor(rule: TIRuleData, index: number): TIRuleData {
  if (rule.colors.length <= 1) {
    return rule;
  }
  const thresholds = [...rule.thresholds];
  const stringThresholds = [...rule.stringThresholds];
  const colors = [...rule.colors];
  const ti = Math.max(0, index - 1);
  thresholds.splice(ti, 1);
  stringThresholds.splice(ti, 1);
  colors.splice(index, 1);
  return { ...rule, colors, thresholds, stringThresholds };
}

/** Invert switch of 0.9.0: reverses the colors and toggles invert */
export function invertRule(rule: TIRuleData, invert: boolean): TIRuleData {
  if (invert === rule.invert) {
    return rule;
  }
  return { ...rule, invert, colors: [...rule.colors].reverse() };
}

export function levelOfRow(rule: TIRuleData, index: number): number {
  return !rule.invert ? rule.colors.length - index - 1 : index;
}

/* ------------------------------------------------------------------ */
/* Metrics of a rule (n: 1 = main metric)                              */
/* ------------------------------------------------------------------ */

/** New metric after the last one; it keeps the type, host and table of the main metric */
export function addMetric(rule: TIRuleData): TIRuleData {
  const list = getRuleMetrics(rule);
  const metric = getDefaultRuleMetricData();
  metric.metricType = rule.metricType;
  metric.host = rule.host || (rule.hostOnly ? rule.alias : '');
  metric.refId = rule.refId;
  return setRuleMetrics(rule, [...list, metric]);
}

/** Copy of metric n inserted just after it */
export function duplicateMetric(rule: TIRuleData, n: number): TIRuleData {
  const list = getRuleMetrics(rule);
  if (n < 1 || n > list.length) {
    return rule;
  }
  const copy = cloneDeep(list[n - 1]);
  copy.disabled = false;
  list.splice(n, 0, copy);
  return setRuleMetrics(rule, list, (m) => (m > n ? m + 1 : m));
}

/** Removes metric n (the last metric cannot be removed); its mappings apply then to all metrics */
export function removeMetric(rule: TIRuleData, n: number): TIRuleData {
  const list = getRuleMetrics(rule);
  if (list.length <= 1 || n < 1 || n > list.length) {
    return rule;
  }
  list.splice(n - 1, 1);
  if (list.length === 1) {
    // a single metric: it cannot be disabled and every mapping applies to it ("all metrics")
    list[0].disabled = false;
    return setRuleMetrics(rule, list, () => 0);
  }
  return setRuleMetrics(rule, list, (m) => (m === n ? 0 : m > n ? m - 1 : m));
}

/** Moves metric n one place up/down; the mappings follow their metric */
export function moveMetric(rule: TIRuleData, n: number, up: boolean): TIRuleData {
  const list = getRuleMetrics(rule);
  const target = up ? n - 1 : n + 1;
  if (n < 1 || n > list.length || target < 1 || target > list.length) {
    return rule;
  }
  [list[n - 1], list[target - 1]] = [list[target - 1], list[n - 1]];
  return setRuleMetrics(rule, list, (m) => (m === n ? target : m === target ? n : m));
}

/** Stores in metric n the per-metric settings of view (a rule edited as if it had only that metric) */
export function updateMetric(rule: TIRuleData, n: number, view: TIRuleData): TIRuleData {
  const list = getRuleMetrics(rule);
  if (n < 1 || n > list.length) {
    return rule;
  }
  list[n - 1] = pickRuleMetric(view);
  return setRuleMetrics(rule, list);
}

/* ------------------------------------------------------------------ */
/* Rule templates                                                      */
/* ------------------------------------------------------------------ */

export type RuleTemplateKind = 'empty' | 'status' | 'value' | 'flow';

export interface RuleTemplateOptions {
  /** raw id or text of the shape (it is escaped and anchored when the mapping uses regular expressions) */
  shapePattern?: string;
  shapeProp?: 'id' | 'value';
  host?: string;
  alias?: string;
  metricPattern?: string;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** Exact-match pattern of a shape for a mapping with (regex) or without regular expressions */
function exactPattern(raw: string, regex: boolean): string {
  return regex ? `/^${escapeRegex(raw)}$/` : raw;
}

export function createRuleFromTemplate(kind: RuleTemplateKind, opts: RuleTemplateOptions = {}): TIRuleData {
  const rule = getDefaultRuleData();
  rule.pattern = opts.metricPattern ?? '/.*/';
  rule.reduce = false;
  const host = (opts.host ?? '').trim();
  if (host) {
    rule.host = host;
    rule.alias = host;
  }
  if (opts.alias) {
    rule.alias = opts.alias;
  }
  if (kind === 'empty') {
    return rule;
  }
  const prop = opts.shapeProp ?? 'id';
  const raw = opts.shapePattern ?? '';
  if (!opts.alias && !host) {
    rule.alias = kind === 'status' ? 'status' : kind === 'value' ? 'value' : 'traffic';
  }
  if (kind === 'status') {
    rule.shapeProp = prop;
    const shape = getDefaultShapeData();
    shape.style = 'fillColor';
    shape.colorOn = 'a';
    shape.pattern = raw ? exactPattern(raw, rule.shapeRegEx) : '';
    rule.shapeData = [shape];
  } else if (kind === 'value') {
    rule.textProp = prop;
    const text = getDefaultTextData();
    text.textReplace = 'content';
    text.textOn = 'wmd';
    text.pattern = raw ? exactPattern(raw, rule.textRegEx) : '';
    rule.textData = [text];
  } else {
    rule.shapeProp = prop;
    rule.eventProp = prop;
    const shape = getDefaultShapeData();
    shape.style = 'strokeColor';
    shape.colorOn = 'a';
    shape.pattern = raw ? exactPattern(raw, rule.shapeRegEx) : '';
    rule.shapeData = [shape];
    const event = getDefaultEventData();
    event.style = 'class_mxEdgeFlow';
    event.eventOn = -1;
    // animation period in ms: faster the higher the value; no animation without traffic
    event.value = '${_value} > 0 ? 1000 : 0';
    event.pattern = exactPattern(raw, rule.eventRegEx);
    rule.eventData = [event];
  }
  return rule;
}

export function appendRule(rules: TIRuleData[], rule: TIRuleData): TIRuleData[] {
  return renumber([...rules, rule]);
}

/** Text of a shape label without HTML tags/entities, trimmed (only used to compare, never rendered) */
export function plainText(html: string | null | undefined): string {
  return String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

const norm = (s: string | null | undefined) => plainText(s).toLowerCase();

/** Host whose name equals (case-insensitive, HTML stripped) the text of the shape, or undefined */
export function findHostForText(hosts: string[], text: string | null | undefined): string | undefined {
  const n = norm(text);
  return n ? hosts.find((h) => norm(h) === n) : undefined;
}

export interface HostRuleMatch {
  host: string;
  cellId: string;
  prop: 'id' | 'value';
  /** raw value of the shape to target (its id, or its plain text) */
  shapePattern: string;
}

/**
 * Hosts with a shape whose text (preferred) or id is the name of the host and without a rule of that host.
 * One match per host (the first shape in the order given).
 */
export function matchHostsToCells(hosts: string[], cells: Array<{ id: string; text: string }>, rules: TIRuleData[]): HostRuleMatch[] {
  const used = new Set(rules.map((r) => norm(r.host)).filter(Boolean));
  const result: HostRuleMatch[] = [];
  const done = new Set<string>();
  hosts.forEach((host) => {
    const key = norm(host);
    if (!key || used.has(key) || done.has(key)) {
      return;
    }
    const byText = cells.find((c) => norm(c.text) === key);
    const byId = byText ? undefined : cells.find((c) => norm(c.id) === key);
    const cell = byText ?? byId;
    if (cell) {
      done.add(key);
      result.push({ host, cellId: cell.id, prop: 'id', shapePattern: cell.id });
    }
  });
  return result;
}

/* ---------- color actions of the events ---------- */
export const DEFAULT_EVENT_COLOR = '#f2495c';

export function isColorEvent(style: string): boolean {
  return CONSTANTS.EVENTMETHODS.find((m) => m.value === style)?.type === 'color';
}

/** a color the picker can show (the value may also be a variable such as ${_color}) */
export function looksLikeColor(value: string | undefined): value is string {
  if (!value) {
    return false;
  }
  const v = value.trim();
  if (/^#[0-9a-f]{3,8}$/i.test(v) || /^(rgb|rgba|hsl|hsla)\([^()]*\)$/i.test(v)) {
    return true;
  }
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && /^[a-z]+$/i.test(v) && CSS.supports('color', v);
}

/** Change of the action of an event: a color action starts with a color, but never replaces a variable or the value of another color action */
export function eventStylePatch<S extends string>(item: { style: string; value?: string }, style: S): { style: S; value?: string } {
  const value = (item.value ?? '').trim();
  const isColor: boolean = looksLikeColor(value);
  const keep = !isColorEvent(style) || isColor || (value !== '' && (isColorEvent(item.style) || value.includes('$')));
  return keep ? { style } : { style, value: DEFAULT_EVENT_COLOR };
}
