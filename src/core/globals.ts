import pako from 'pako';
import * as acorn from 'acorn';
// @ts-ignore no types
import vkbeautify from 'vkbeautify';
import type {
  TStyleEventElt,
  TSelectString,
  TPropertieKey,
  TVariableKeys,
  TAggregationKeys,
  TValueMappingKeys,
} from '../types';

/* ------------------------------------------------------------------ */
/* Constants (same values/labels as the original plugin)               */
/* ------------------------------------------------------------------ */
export const CONSTANTS = {
  CONF_TOOLTIPS_DELAY: 200,
  CONF_GRAPHHOVER_DELAY: 50,
  CONF_COLORS_STEPS: 5,
  CONF_COLORS_MS: 50,
  CONF_ANIMS_STEP: 5,
  CONF_ANIMS_MS: 50,
  CONF_BLINK_COLOR: '#f5f242',

  VAR_STR_RULENAME: '_rule' as TVariableKeys,
  VAR_NUM_LEVEL: '_level' as TVariableKeys,
  VAR_NUM_VALUE: '_value' as TVariableKeys,
  VAR_STR_FORMATED: '_formated' as TVariableKeys,
  VAR_STR_COLOR: '_color' as TVariableKeys,

  TOOLTIP_APPLYON: [
    { text: 'Warning / Critical', value: 'wc' },
    { text: 'Always', value: 'a' },
  ] as TSelectString[],
  COLOR_APPLYON: [
    { text: 'Never', value: 'n' },
    { text: 'Warning / Critical', value: 'wc' },
    { text: 'Always', value: 'a' },
  ] as TSelectString[],
  TEXT_APPLYON: [
    { text: 'Never', value: 'n' },
    { text: 'When Metric Displayed', value: 'wmd' },
    { text: 'Warning / Critical', value: 'wc' },
    { text: 'Critical Only', value: 'co' },
  ] as TSelectString[],
  LINK_APPLYON: [
    { text: 'Warning / Critical', value: 'wc' },
    { text: 'Always', value: 'a' },
  ] as TSelectString[],
  VALUE_TYPES: [
    { text: 'Number', value: 'number' },
    { text: 'String', value: 'string' },
    { text: 'Date', value: 'date' },
  ] as TSelectString[],
  METRIC_TYPES: [
    { text: 'Series', value: 'serie' },
    { text: 'Table', value: 'table' },
  ] as TSelectString[],
  SOURCE_TYPES: [
    { text: 'XML', value: 'xml' },
    { text: 'CSV', value: 'csv' },
  ] as TSelectString[],
  DIOTHEME_TYPES: [
    { text: 'Dark', value: 'dark' },
    { text: 'Light', value: 'kennedy' },
    { text: 'Mobile', value: 'minimal' },
    { text: 'atlas', value: 'atlas' },
  ] as TSelectString[],
  IDENT_TYPES: [
    { text: 'Id', value: 'id' },
    { text: 'Label', value: 'value' },
  ] as Array<{ text: string; value: TPropertieKey }>,
  AGGREGATION_TYPES: [
    { text: 'First', value: 'first' },
    { text: 'First (not null)', value: 'first_notnull' },
    { text: 'Last', value: 'current' },
    { text: 'Last (not null)', value: 'current_notnull' },
    { text: 'Min', value: 'min' },
    { text: 'Max', value: 'max' },
    { text: 'Sum', value: 'total' },
    { text: 'Avg', value: 'avg' },
    { text: 'Count', value: 'count' },
    { text: 'Delta', value: 'delta' },
    { text: 'Range', value: 'range' },
    { text: 'Diff', value: 'diff' },
    { text: 'Time of last point', value: 'last_time' },
  ] as Array<{ text: string; value: TAggregationKeys }>,
  TOOLTIP_GRAPH_TYPES: [
    { text: 'Line', value: 'line' },
    { text: 'Histogram', value: 'bar' },
  ] as TSelectString[],
  TOOLTIP_GRAPH_SCALE_TYPES: [
    { text: 'Linear', value: 'linear' },
    { text: 'Logarithmic', value: 'log' },
  ] as TSelectString[],
  TOOLTIP_GRAPH_SIZE_TYPES: [
    { text: 'Adjustable', value: '100%' },
    { text: 'Small', value: '100px' },
    { text: 'Medium', value: '200px' },
    { text: 'Large', value: '400px' },
  ] as TSelectString[],
  TOOLTIP_DIRECTION_TYPES: [
    { text: 'Vertical', value: 'v' },
    { text: 'Horizontal ', value: 'h' },
  ] as TSelectString[],
  VALUE_DATEFORMAT_TYPES: [
    { text: 'YYYY-MM-DD HH:mm:ss', value: 'YYYY-MM-DD HH:mm:ss' },
    { text: 'YYYY-MM-DD HH:mm:ss.SSS', value: 'YYYY-MM-DD HH:mm:ss.SSS' },
    { text: 'MM/DD/YY h:mm:ss a', value: 'MM/DD/YY h:mm:ss a' },
    { text: 'MMMM D, YYYY LT', value: 'MMMM D, YYYY LT' },
    { text: 'YYYY-MM-DD', value: 'YYYY-MM-DD' },
  ] as TSelectString[],
  VALUEMAPPINGTYPES: [
    { text: 'Value to text', value: 1 },
    { text: 'Range to text', value: 2 },
  ] as Array<{ text: string; value: TValueMappingKeys }>,
  TEXTMETHODS: [
    { text: 'All content', value: 'content' },
    { text: 'Substring', value: 'pattern', placeholder: '/RegEx/' },
    { text: 'Append (Space) ', value: 'as' },
    { text: 'Append (New line) ', value: 'anl' },
  ] as Array<TSelectString & { placeholder?: string }>,
  COLORMETHODS: [
    { text: 'Shape Stroke/Border', value: 'strokeColor' },
    { text: 'Shape Fill', value: 'fillColor' },
    { text: 'Shape Gradient', value: 'gradientColor' },
    { text: 'Label font color', value: 'fontColor' },
    { text: 'Label background color', value: 'labelBackgroundColor' },
    { text: 'Label border color', value: 'labelBorderColor' },
    { text: 'Image background', value: 'imageBackground' },
    { text: 'Image border', value: 'imageBorder' },
  ] as TSelectString[],
  EVENTMETHODS: [
    { text: 'Shape : Change form (text)', value: 'shape', type: 'text', placeholder: 'Shape name' },
    { text: 'Shape : Rotate Shape (0-360)', value: 'rotation', type: 'number', placeholder: '0-360', default: 0 },
    { text: 'Shape : Blink (frequency ms)', value: 'blink', type: 'number', placeholder: 'Number in ms', default: 500 },
    // 1.8.3: color changed by an event (same color state as the color mappings: the highest level wins)
    { text: 'Shape : Change fill color', value: 'fillColor', type: 'color', placeholder: 'Color' },
    { text: 'Shape : Change border/line color', value: 'strokeColor', type: 'color', placeholder: 'Color' },
    { text: 'Label : Change font color', value: 'fontColor', type: 'color', placeholder: 'Color' },
    { text: 'Shape : Hide/Show (0|1)', value: 'visibility', type: 'number', placeholder: '0 or 1', typeahead: '0|1' },
    { text: 'Shape : Height (number)', value: 'height', type: 'number', placeholder: 'Number of px' },
    { text: 'Shape : Width (number)', value: 'width', type: 'number', placeholder: 'Number of px' },
    { text: 'Shape : Resize (percent)', value: 'size', type: 'number', placeholder: 'percent' },
    { text: 'Shape : Opacity (0-100)', value: 'opacity', type: 'number', placeholder: '0-100', default: 100 },
    {
      text: 'Shape : Gradient direction',
      value: 'gradientDirection',
      type: 'text',
      placeholder: 'Direction name',
      default: 'south',
      typeahead: 'south|east|north|west',
    },
    {
      text: 'Shape : Collapse/Expand (0|1)',
      value: 'fold',
      type: 'number',
      placeholder: '0 or 1',
      typeahead: '0|1',
      default: '1',
    },
    { text: 'Shape : Change position in Bar (0-100)', value: 'barPos', type: 'number', placeholder: '0-100' },
    { text: 'Shape : Flip horizontally (0|1)', value: 'flipH', type: 'number', placeholder: '0 or 1', typeahead: '0|1' },
    { text: 'Shape : Flip vertically (0|1)', value: 'flipV', type: 'number', placeholder: '0 or 1', typeahead: '0|1' },
    {
      text: 'Arrow : change start marker (text)',
      value: 'startArrow',
      type: 'text',
      placeholder: 'Marker',
      typeahead:
        'none|classic|classicThin|block|blockThin|open|openThin|oval|diamond|diamondThin|openAsync|async|box|halfCircle|dash|cross|circlePlus|circle|ERone|ERmandOne|ERoneToMany|ERzeroToOne',
    },
    {
      text: 'Arrow : change end marker (text)',
      value: 'endArrow',
      type: 'text',
      placeholder: 'Marker',
      typeahead:
        'none|classic|classicThin|block|blockThin|open|openThin|oval|diamond|diamondThin|openAsync|async|box|halfCircle|dash|cross|circlePlus|circle|ERone|ERmandOne|ERoneToMany|ERzeroToOne',
    },
    { text: 'Arrow : Animate flow (frequency ms)', value: 'class_mxEdgeFlow', type: 'number', placeholder: 'Number in ms' },
    { text: 'Arrow : Animate flow both ways (double line)', value: 'class_mxEdgeFlowBoth', type: 'number', placeholder: 'Number in ms' },
    { text: 'Label : Replace text (text)', value: 'text', type: 'text', placeholder: 'Text' },
    { text: 'Label : Font Size (numeric)', value: 'fontSize', type: 'number', placeholder: 'Number' },
    { text: 'Label : Opacity (numeric)', value: 'textOpacity', type: 'number', placeholder: '0-100', default: 100 },
    { text: 'Image : Change URL (text)', value: 'image', type: 'text', placeholder: 'Url' },
  ] as TStyleEventElt[],
  LOCALVARIABLENAMES: [
    { text: 'Name of the rule', value: '_rule' },
    { text: 'Current color according to the thresholds', value: '_color' },
    { text: 'Current raw value according to the aggregation', value: '_value' },
    { text: 'Current level according to the thresholds', value: '_level' },
    { text: 'Current formatted value according to the type', value: '_formated' },
  ] as Array<{ text: string; value: TVariableKeys }>,
};

/* ------------------------------------------------------------------ */
/* Logs                                                                */
/* ------------------------------------------------------------------ */
export const log = {
  level: 2, // 0 debug, 1 info, 2 warn, 3 error
  debug(...args: any[]) {
    if (log.level <= 0) {
      console.log('GF DEBUG :', ...args);
    }
  },
  info(...args: any[]) {
    if (log.level <= 1) {
      console.info('GF INFO :', ...args);
    }
  },
  warn(...args: any[]) {
    if (log.level <= 2) {
      console.warn('GF WARN :', ...args);
    }
  },
  error(...args: any[]) {
    if (log.level <= 3) {
      console.error('GF ERROR :', ...args);
    }
  },
};

/* ------------------------------------------------------------------ */
/* Timers: one registry per graph instance (was global in 0.9.0, which */
/* made animations of cells with the same id collide between panels)   */
/* ------------------------------------------------------------------ */
export class GFTimers {
  private timeouts = new Map<string, number>();
  private intervals = new Map<string, number>();
  private destroyed = false;

  setTimeout(fc: () => void, ms: number, id: string): string {
    this.clearTimeout(id);
    if (this.destroyed) {
      return id;
    }
    const handle = window.setTimeout(() => {
      this.timeouts.delete(id);
      fc();
    }, ms);
    this.timeouts.set(id, handle);
    return id;
  }

  clearTimeout(id: string) {
    const h = this.timeouts.get(id);
    if (h !== undefined) {
      window.clearTimeout(h);
      this.timeouts.delete(id);
    }
  }

  setInterval(fc: () => void, ms: number, id: string): string {
    this.clearInterval(id);
    if (this.destroyed) {
      return id;
    }
    this.intervals.set(id, window.setInterval(fc, ms));
    return id;
  }

  clearInterval(id: string) {
    const h = this.intervals.get(id);
    if (h !== undefined) {
      window.clearInterval(h);
      this.intervals.delete(id);
    }
  }

  /** stops every pending timer (the object stays usable) */
  clearAll() {
    this.timeouts.forEach((h) => window.clearTimeout(h));
    this.intervals.forEach((h) => window.clearInterval(h));
    this.timeouts.clear();
    this.intervals.clear();
  }

  destroy() {
    this.destroyed = true;
    this.timeouts.forEach((h) => window.clearTimeout(h));
    this.intervals.forEach((h) => window.clearInterval(h));
    this.timeouts.clear();
    this.intervals.clear();
  }
}

/* ------------------------------------------------------------------ */
/* Utils (port of utils_raw.js)                                        */
/* ------------------------------------------------------------------ */
function bytesToString(arr: Uint8Array): string {
  let str = '';
  for (let i = 0; i < arr.length; i += 1) {
    str += String.fromCharCode(arr[i]);
  }
  return str;
}

function stringToBytes(str: string): Uint8Array {
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    arr[i] = str.charCodeAt(i);
  }
  return arr;
}

function parseXml(xml: string): Document {
  return new DOMParser().parseFromString(xml, 'text/xml');
}

// Identifiers shadowed when evaluating event values so that words such as "document"
// (a draw.io shape name) are not resolved to browser globals.
const SHADOWED = [
  'window',
  'self',
  'globalThis',
  'document',
  'top',
  'parent',
  'frames',
  'location',
  'name',
  'status',
  'origin',
  'history',
  'navigator',
  'event',
  'length',
  'open',
  'close',
  'print',
  'fetch',
  'XMLHttpRequest',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'Function',
];

export const utils = {
  uniqueID(): string {
    const chr4 = () => Math.random().toString(16).slice(-4).padStart(4, '0');
    return `${chr4() + chr4()}-${chr4()}-${chr4()}-${chr4()}-${chr4()}${chr4()}${chr4()}`;
  },

  encode(data: string, encode: boolean, deflate: boolean, base64: boolean): string {
    let result = data;
    if (encode) {
      result = encodeURIComponent(result);
    }
    if (deflate && result.length > 0) {
      result = bytesToString(pako.deflateRaw(stringToBytes(result)));
    }
    if (base64) {
      result = btoa(result);
    }
    return result;
  },

  decode(data: string, encode: boolean, deflate: boolean, base64: boolean): string {
    try {
      const node = parseXml(data).documentElement;
      if (node != null && node.nodeName === 'mxfile') {
        const diagrams = node.getElementsByTagName('diagram');
        if (diagrams.length > 0) {
          // A diagram can contain either a compressed text or an uncompressed <mxGraphModel>
          const first = diagrams[0];
          const model = first.getElementsByTagName('mxGraphModel');
          if (model.length > 0) {
            return new XMLSerializer().serializeToString(model[0]);
          }
          data = (first.textContent || '').trim();
        }
      }
    } catch (e) {
      // not xml
    }
    if (base64) {
      data = atob(data);
    }
    if (deflate && data.length > 0) {
      data = bytesToString(pako.inflateRaw(stringToBytes(data)));
    }
    if (encode) {
      data = decodeURIComponent(data);
    }
    return data;
  },

  /** true when the source is a compressed draw.io definition */
  isencoded(data: string): boolean {
    try {
      const doc = parseXml(data);
      if (doc.getElementsByTagName('parsererror').length > 0) {
        // not an xml document: compressed text if it does not contain a model
        return data.indexOf('mxGraphModel') === -1;
      }
      const node = doc.documentElement;
      if (node != null && node.nodeName === 'mxfile') {
        const diagrams = node.getElementsByTagName('diagram');
        if (diagrams.length > 0) {
          return true;
        }
      } else {
        return data.indexOf('mxGraphModel') === -1;
      }
    } catch (error) {
      return true;
    }
    return false;
  },

  stringToJsRegex(str: string): RegExp {
    if (str[0] !== '/') {
      return new RegExp(`^${str}$`);
    }
    const match = str.match(new RegExp('^/(.*?)/(g?i?m?s?u?y?)$'));
    if (!match) {
      return new RegExp(`^${str}$`);
    }
    return new RegExp(match[1], match[2]);
  },

  matchString(str: any, pattern: string | undefined | null, regex = true): boolean {
    if (
      str === null ||
      str === undefined ||
      pattern === null ||
      pattern === undefined ||
      String(str).length === 0 ||
      pattern.length === 0
    ) {
      return false;
    }
    str = String(str);
    if (str === pattern) {
      return true;
    }
    if (regex) {
      try {
        const re = utils.stringToJsRegex(pattern);
        return re.test(str);
      } catch (error) {
        log.warn('Invalid regular expression', pattern);
        return false;
      }
    }
    return false;
  },

  minify(text: string): string {
    try {
      return vkbeautify.xmlmin(text, false);
    } catch (error) {
      return text;
    }
  },

  prettify(text: string): string {
    try {
      return vkbeautify.xml(text);
    } catch (error) {
      return text;
    }
  },

  /**
   * Evaluates an expression written by the dashboard author in an event/animation mapping value
   * (same feature as safe-eval in 0.9.0). If it is not a valid expression the raw text is returned.
   */
  evalIt(code: any): any {
    if (typeof code !== 'string') {
      return code;
    }
    const trimmed = code.trim();
    if (trimmed.length === 0) {
      return code;
    }
    try {
      const fn = new Function(...SHADOWED, `"use strict"; return (${trimmed}\n);`);
      const result = fn(...SHADOWED.map(() => undefined));
      if (result === undefined || typeof result === 'object' || typeof result === 'function') {
        return code;
      }
      return result;
    } catch (error) {
      return code;
    }
  },

  /** Evaluates an expression (already safe) with the given parameters; undefined if not evaluable */
  evalWithParams(code: string, params: Record<string, any>): any {
    const trimmed = code.trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    const names = Object.keys(params);
    try {
      const fn = new Function(...SHADOWED, ...names, `"use strict"; return (${trimmed}\n);`);
      const result = fn(...SHADOWED.map(() => undefined), ...names.map((n) => params[n]));
      if (result === undefined || typeof result === 'object' || typeof result === 'function') {
        return undefined;
      }
      return result;
    } catch (error) {
      return undefined;
    }
  },

  escapeHtml(text: any): string {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  getIntervalCounter(begin: number, end: number, count: number): number[] {
    const result: number[] = [];
    const distance = end - begin;
    const step = Math.round(distance / count);
    let current = begin;
    let index = 0;
    for (index = 0; index < count; index++) {
      current += step;
      result.push(current);
    }
    result[index] = end;
    return result;
  },
};

/* ------------------------------------------------------------------ */
/* Variables (port of GFVariables)                                     */
/* ------------------------------------------------------------------ */
export type ReplaceVariablesFn = (text: string) => string;

export class GFVariables {
  private _variables = new Map<string, any>();
  constructor(private replaceFn?: ReplaceVariablesFn) {}

  static getAvailableLocalVarNames(): string[] {
    return CONSTANTS.LOCALVARIABLENAMES.map((x) => '${' + x.value + '}');
  }

  set(key: TVariableKeys, value: any): this {
    this._variables.set(key, value);
    return this;
  }

  get(key: TVariableKeys): any {
    return this._variables.get(key);
  }

  clear(): this {
    this._variables.clear();
    return this;
  }

  replaceText(text: string): string {
    if (text === undefined || text === null) {
      return text;
    }
    let result = String(text);
    try {
      if (this.replaceFn) {
        result = this.replaceFn(result);
      }
      for (const [key, value] of this._variables) {
        result = result.split('${' + key + '}').join(String(value));
      }
    } catch (error) {
      return result;
    }
    return result;
  }

  /**
   * Replaces the variables then evaluates the expression (event/animation values), like 0.9.0.
   * The values come from the data source or from the URL (dashboard variables), so they are never
   * spliced into the source code: the expression is tokenized (acorn) and each reference becomes
   * - a function parameter when it is an operand,
   * - escaped content when it is inside a string literal.
   * Anything else (reference in a regex, a template literal, glued to an identifier...) is not
   * evaluated and the replaced text is returned, like an expression that fails in 0.9.0.
   */
  eval(text: string): any {
    const replaced = this.replaceText(text);
    if (typeof text !== 'string') {
      return replaced;
    }
    try {
      const compiled = this.compile(text);
      if (!compiled) {
        return replaced;
      }
      const result = utils.evalWithParams(compiled.source, compiled.params);
      return result === undefined ? replaced : result;
    } catch (e) {
      return replaced;
    }
  }

  private variableValue(ref: string): { found: boolean; value: any } {
    const m = /^\$\{(_\w+)\}$/.exec(ref);
    if (m && this._variables.has(m[1])) {
      return { found: true, value: this._variables.get(m[1]) };
    }
    if (this.replaceFn) {
      const v = this.replaceFn(ref);
      if (v !== ref) {
        return { found: true, value: v };
      }
    }
    return { found: false, value: ref };
  }

  private compile(template: string): { source: string; params: Record<string, any> } | null {
    // 1. references -> placeholders made of identifier characters (random, cannot collide)
    let nonce = Math.random().toString(36).slice(2, 10);
    while (template.includes(nonce)) {
      nonce = Math.random().toString(36).slice(2, 10);
    }
    const ph = `__GFPH${nonce}_`;
    const values: any[] = [];
    const withPlaceholders = template.replace(new RegExp(VARIABLE_REF.source, 'g'), (ref) => {
      const { found, value } = this.variableValue(ref);
      if (!found) {
        return ref;
      }
      values.push(value);
      return `${ph}${values.length - 1}_`;
    });
    if (values.length === 0) {
      return { source: withPlaceholders, params: {} };
    }
    // 2. tokenize, so text inside quotes keeps its exact value ('2.00', '007')
    let tokenized: { source: string; params: Record<string, any> } | null = null;
    try {
      tokenized = this.tokenize(withPlaceholders, ph, nonce, values);
    } catch (e) {
      tokenized = null; // syntax error, e.g. a reference glued to a number: 1${_value}
    }
    if (tokenized) {
      return tokenized;
    }
    // 3. not tokenizable but every value is a literal that cannot add code (number, boolean, null...):
    //    textual substitution, exactly as 0.9.0 (1${_value} -> 121)
    if (values.every((v) => toSafeLiteral(v) !== undefined)) {
      return {
        source: withPlaceholders.replace(new RegExp(`${ph}(\\d+)_`, 'g'), (_x, n) => toSafeLiteral(values[Number(n)]) as string),
        params: {},
      };
    }
    return null;
  }

  private tokenize(
    withPlaceholders: string,
    ph: string,
    nonce: string,
    values: any[]
  ): { source: string; params: Record<string, any> } | null {
    // HTML-like comments (Annex B): V8 and acorn read them differently, not supported with variables
    if (withPlaceholders.includes('<!--') || withPlaceholders.includes('-->')) {
      return null;
    }
    const wrapped = `(${withPlaceholders}\n)`;
    const placeholderRe = new RegExp(`${ph}(\\d+)_`, 'g');
    const hasPlaceholder = (t: string) => t.includes(ph);
    const params: Record<string, any> = {};
    let out = '';
    let last = 0;
    // The tokenizer guesses regex vs division without the grammar (e.g. after `await`); the parser
    // decides. Each token holding a placeholder must be a string literal or an identifier of the tree.
    const nodes = syntaxNodes(acorn.parse(wrapped, { ecmaVersion: 2022, sourceType: 'script' }));
    const tokens = acorn.tokenizer(wrapped, { ecmaVersion: 2022, allowHashBang: false });
    for (const token of tokens) {
      const raw = wrapped.slice(token.start, token.end);
      const between = wrapped.slice(last, token.start);
      if (hasPlaceholder(between)) {
        // reference inside a comment: dropped with the comment
      }
      out += between.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ');
      last = token.end;
      if (!hasPlaceholder(raw)) {
        out += raw;
        continue;
      }
      const type = token.type.label;
      const kind = nodes.get(`${token.start}:${token.end}`);
      if ((type === 'name' && kind !== 'identifier') || (type === 'string' && kind !== 'string')) {
        return null;
      }
      if (type === 'name') {
        const m = new RegExp(`^${ph}(\\d+)_$`).exec(raw);
        if (!m) {
          return null;
        }
        const value = values[Number(m[1])];
        // 0.9.0: a text value outside quotes was an identifier (error -> text); keep that
        const literal = toSafeLiteral(value);
        if (literal === undefined) {
          return null;
        }
        const name = `__gfv${nonce}_${m[1]}`;
        params[name] = literalValue(literal);
        out += name;
      } else if (type === 'string') {
        const cooked = String((token as any).value).replace(placeholderRe, (_x, n) => String(values[Number(n)]));
        out += JSON.stringify(cooked);
      } else {
        // regex, template literal...: not supported with variables
        return null;
      }
    }
    const rest = wrapped.slice(last);
    if (hasPlaceholder(rest)) {
      return null;
    }
    out += rest.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ');
    return { source: out, params };
  }
}

const VARIABLE_REF = /\$\{[^}]*\}|\[\[[^\]]*\]\]|\$\w+/;

// only spaces/tabs around: a line break could end a // comment of the expression
const NUMERIC = /^[ \t]*[-+]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?[ \t]*$|^[ \t]*0x[0-9a-f]+[ \t]*$/i;
const KEYWORD = /^[ \t]*(true|false|null|undefined|NaN|-?Infinity)[ \t]*$/;
// leading zero (007): invalid in strict mode, written as its number instead
const LEADING_ZERO = /^[ \t]*[-+]?0\d/;

/**
 * JavaScript literal of a value when inserting it as text cannot add code (numbers, booleans,
 * null, undefined, NaN, Infinity — what 0.9.0 evaluated after its textual substitution);
 * undefined for any other value.
 */
function toSafeLiteral(value: any): string | undefined {
  if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'number') {
    return String(value);
  }
  if (typeof value === 'string') {
    if (KEYWORD.test(value)) {
      return value;
    }
    if (NUMERIC.test(value)) {
      return LEADING_ZERO.test(value) ? String(Number(value)) : value;
    }
  }
  return undefined;
}

/** start:end of every string literal and identifier of a syntax tree */
function syntaxNodes(root: any): Map<string, 'string' | 'identifier'> {
  const result = new Map<string, 'string' | 'identifier'>();
  const stack: any[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') {
      continue;
    }
    if (Array.isArray(node)) {
      stack.push(...node);
      continue;
    }
    if (node.type === 'Literal' && typeof node.value === 'string') {
      result.set(`${node.start}:${node.end}`, 'string');
    } else if (node.type === 'Identifier') {
      result.set(`${node.start}:${node.end}`, 'identifier');
    }
    for (const key of Object.keys(node)) {
      const child = node[key];
      if (child && typeof child === 'object' && key !== 'loc') {
        stack.push(child);
      }
    }
  }
  return result;
}

function literalValue(literal: string): any {
  switch (literal.trim()) {
    case 'true':
      return true;
    case 'false':
      return false;
    case 'null':
      return null;
    case 'undefined':
      return undefined;
    case 'NaN':
      return NaN;
    case 'Infinity':
      return Infinity;
    case '-Infinity':
      return -Infinity;
    default:
      return Number(literal);
  }
}
