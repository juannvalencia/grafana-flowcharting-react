import chroma from 'chroma-js';
import { log } from './globals';

/** color values of draw.io / mxGraph styles that are not colors */
const STYLE_KEYWORDS = new Set(['none', 'default', 'inherit', 'transparent', 'swimlane', 'indicated']);
const LIGHT_DARK = /^light-dark\([^();]+(\([^();]*\)[^();]*)*\)$/i;

/** Can the value be written as a color of a cell style? */
export function isStyleColor(value: any): boolean {
  if (typeof value === 'number') {
    return chroma.valid(value);
  }
  if (typeof value !== 'string') {
    return false;
  }
  const v = value.trim();
  if (v === '' || v.includes(';')) {
    return false;
  }
  if (STYLE_KEYWORDS.has(v.toLowerCase()) || LIGHT_DARK.test(v) || chroma.valid(v)) {
    return true;
  }
  // notations of CSS that chroma does not know, e.g. rgb(0 0 0 / 50%)
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && /^[a-z]+\(/i.test(v) && CSS.supports('color', v);
}

const warned = new Set<string>();

/** one warning per value: the rules are evaluated at each refresh */
export function warnInvalidColor(style: string, value: any) {
  const key = `${style}=${String(value)}`;
  if (!warned.has(key) && warned.size < 100) {
    warned.add(key);
    log.warn('Invalid color ignored', key);
  }
}
