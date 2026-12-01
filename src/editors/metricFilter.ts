import { utils } from '../core/globals';
import { t } from '../i18n';

/**
 * Live filter of the "Apply to metrics" list.
 *
 * The rule keeps the 0.9.0 semantics (utils.matchString): exact name, or a regex
 * (`/body/flags`, partial match; or text with regex characters, whole name `^text$`).
 * This only computes what is shown while typing; it never changes what is saved.
 */

export interface MetricOption {
  value: string;
  description?: string;
}

export interface MetricFilterItem extends MetricOption {
  /** the rule (saved pattern = current text) applies to this series */
  ruleMatch: boolean;
}

/**
 * all: every series (empty text or list button)
 * text: plain text, listed if the name or labels contain it
 * anchored: text with regex characters (whole name), plus partial matches as candidates
 * regex: closed /.../flags regex (partial match), as the rule
 * open: "/..." not closed yet: preview of the body as a regex
 */
export type MetricFilterMode = 'all' | 'text' | 'anchored' | 'regex' | 'open';

export interface MetricFilterResult {
  mode: MetricFilterMode;
  /** listed series, those the rule applies to first (except mode all) */
  items: MetricFilterItem[];
  /** number of series the rule applies to */
  ruleCount: number;
  total: number;
  /** invalid regular expression */
  error?: string;
}

const REGEX_CHARS = /[.*+?^${}()|[\]\\]/;
const CLOSED_REGEX = /^\/(.*?)\/(g?i?m?s?u?y?)$/;

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function test(re: RegExp, value: string): boolean {
  // g / y flags make test() stateful
  re.lastIndex = 0;
  return re.test(value);
}

/** same result as utils.matchString(value, pattern) with the regex compiled once */
function ruleMatcher(pattern: string): { match: (value: string) => boolean; error?: string } {
  if (!pattern) {
    return { match: () => false };
  }
  let re: RegExp | null = null;
  let error: string | undefined;
  try {
    re = utils.stringToJsRegex(pattern);
  } catch (e) {
    error = errorText(e);
  }
  return {
    match: (value: string) => value.length > 0 && (value === pattern || (re !== null && test(re, value))),
    error,
  };
}

function contains(item: MetricOption, q: string): boolean {
  return `${item.value} ${item.description ?? ''}`.toLowerCase().includes(q);
}

function sortRuleFirst(items: MetricFilterItem[]): MetricFilterItem[] {
  return [...items.filter((i) => i.ruleMatch), ...items.filter((i) => !i.ruleMatch)];
}

export function filterMetrics(options: MetricOption[], text: string, showAll = false): MetricFilterResult {
  const total = options.length;
  const pattern = text ?? '';
  const rule = ruleMatcher(pattern);
  const marked: MetricFilterItem[] = options.map((o) => ({ ...o, ruleMatch: rule.match(o.value) }));
  const ruleCount = marked.filter((i) => i.ruleMatch).length;

  if (showAll || pattern.length === 0) {
    return { mode: 'all', items: marked, ruleCount, total };
  }

  if (pattern.startsWith('/')) {
    if (CLOSED_REGEX.test(pattern)) {
      return { mode: 'regex', items: marked.filter((i) => i.ruleMatch), ruleCount, total, error: rule.error };
    }
    // regex being written: preview of its body
    const body = pattern.slice(1);
    if (body.length === 0) {
      return { mode: 'open', items: marked, ruleCount, total };
    }
    try {
      const re = new RegExp(body);
      return { mode: 'open', items: sortRuleFirst(marked.filter((i) => i.ruleMatch || test(re, i.value))), ruleCount, total };
    } catch (e) {
      return { mode: 'open', items: marked.filter((i) => i.ruleMatch), ruleCount, total, error: errorText(e) };
    }
  }

  const q = pattern.toLowerCase();
  if (REGEX_CHARS.test(pattern)) {
    // whole-name regex for the rule; partial matches (case insensitive) and plain text are candidates
    let partial: RegExp | null = null;
    try {
      partial = new RegExp(pattern, 'i');
    } catch (e) {
      // e.g. "cpu (srv" while typing: searched as text
    }
    const items = marked.filter((i) => i.ruleMatch || contains(i, q) || (partial !== null && test(partial, i.value)));
    return { mode: 'anchored', items: sortRuleFirst(items), ruleCount, total, error: rule.error };
  }

  return { mode: 'text', items: sortRuleFirst(marked.filter((i) => i.ruleMatch || contains(i, q))), ruleCount, total };
}

/** one-line summary shown above the list */
export function describeFilter(r: MetricFilterResult, text: string): string {
  const v = { total: r.total, rule: r.ruleCount, shown: r.items.length };
  switch (r.mode) {
    case 'all':
      return text ? t('{total} series. The pattern applies to {rule}.', v) : t('{total} series. Type a name or a regex (/.../) to filter.', v);
    case 'text':
      return t('{shown} of {total} series contain the text. Exact name: the rule applies to {rule}.', v);
    case 'anchored':
      return t('Regex on the whole name: the rule applies to {rule} of {total} series. Others listed match partially (use /.../ for partial match).', v);
    case 'regex':
      return t('Regex: the rule applies to {rule} of {total} series.', v);
    case 'open':
      return t('Regex not closed: {shown} of {total} series match. Add the closing / (the rule applies to {rule} until then).', v);
  }
}
