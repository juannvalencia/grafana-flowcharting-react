import * as fs from 'fs';
import * as path from 'path';
import { MESSAGES } from '../i18n/messages';
import { getLang, setLang, t } from '../i18n';

const SRC = path.resolve(__dirname, '..');

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      return ['__tests__', 'libs', 'i18n', 'static', 'img'].includes(e.name) ? [] : files(p);
    }
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

const unquote = (q: string, body: string) => (q === "'" ? body.replace(/\\'/g, "'") : body.replace(/\\"/g, '"'));

/** texts that are not translated: no letters, URLs, formats, product names, single tokens of code */
function isTranslatable(text: string): boolean {
  const s = text.trim();
  if (!/[A-Za-z]{2,}/.test(s)) {
    return false;
  }
  if (/^(https?:|\/)/.test(s) || /^[A-Z]{2,5}$/.test(s) || /^[YMDHhmsSaLT:\/., -]+$/.test(s)) {
    return false;
  }
  return !NOT_TRANSLATED.has(s);
}

const NOT_TRANSLATED = new Set([
  'XML',
  'CSV',
  'atlas',
  'OpenStreetMap',
  'Google Maps',
  'AIza…',
  'host',
  'lat',
  'lon',
  'auto',
  'Grafana',
  'draw.io XML',
  'draw.io CSV',
  'values',
]);

/** English texts of the interface found in the source code */
function collectTexts(): Map<string, string> {
  const found = new Map<string, string>();
  const add = (text: string, where: string) => {
    if (isTranslatable(text)) {
      found.set(text.trim(), where);
    }
  };
  for (const file of files(SRC)) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(SRC, file);
    // t('...') / t("...")
    for (const m of src.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) {
      add(unquote(m[1], m[2]), rel);
    }
    if (rel.startsWith('editors') || rel === path.join('core', 'globals.ts')) {
      // texts translated by Row, SectionTitle, Picker, SuggestInput, MappingSection
      for (const m of src.matchAll(/(?<![-\w])(label|title|placeholder|info)="([^"]*)"/g)) {
        add(m[2], rel);
      }
      for (const m of src.matchAll(/\b(text|placeholder): '((?:\\.|[^'])*)'/g)) {
        add(unquote("'", m[2]), rel);
      }
      for (const m of src.matchAll(/placeholder=\{[^}]*?\?\s*'([^']*)'\s*:\s*'([^']*)'\}/g)) {
        add(m[1], rel);
        add(m[2], rel);
      }
    }
  }
  return found;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('translations', () => {
  const texts = collectTexts();

  test('the source has texts to translate (extraction works)', () => {
    expect(texts.size).toBeGreaterThan(200);
    expect(texts.has('Add metric')).toBe(true);
    expect(texts.has('Apply to metrics')).toBe(true);
    expect(texts.has('Shape : Blink (frequency ms)')).toBe(true);
  });

  test('every text of the interface has a Spanish, French and Portuguese translation', () => {
    const missing = [...texts.entries()]
      .filter(([text]) => !MESSAGES[text] || !MESSAGES[text].es || !MESSAGES[text].fr || !MESSAGES[text].pt)
      .map(([text, where]) => `${where}: ${text}`);
    expect(missing).toEqual([]);
  });

  test('translations keep the {placeholders} of the English text', () => {
    const wrong: string[] = [];
    for (const [en, tr] of Object.entries(MESSAGES)) {
      for (const lang of ['es', 'fr', 'pt'] as const) {
        if (placeholders(en).join(',') !== placeholders(tr[lang]).join(',')) {
          wrong.push(`${lang}: ${en} -> ${tr[lang]}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  test('no translation is left over from removed texts', () => {
    const unused = Object.keys(MESSAGES).filter((k) => !texts.has(k) && !EXTRA_KEYS.has(k));
    expect(unused).toEqual([]);
  });

  test('t() translates, keeps unknown texts and replaces variables', () => {
    const before = getLang();
    try {
      setLang('es');
      expect(t('Add metric')).toBe(MESSAGES['Add metric'].es);
      expect(t('cpu_srv1')).toBe('cpu_srv1');
      expect(t('Metric {n}: {label}', { n: 2, label: 'mem' })).toContain('mem');
      setLang('en');
      expect(t('Metric {n}: {label}', { n: 2, label: 'mem' })).toBe('Metric 2: mem');
    } finally {
      setLang(before);
    }
  });
});

/** keys used through variables (not literal in the code) */
// the import errors are English constants of migration.ts translated with t(error) in the editor
const EXTRA_KEYS = new Set<string>([
  'Flowchart',
  'Rules',
  'Mapping',
  'Inspect',
  'Inspector',
  'Paste the panel JSON first',
  'The text is not valid JSON',
  'The JSON must be the panel object (or its options)',
  'No FlowCharting data found (rulesData / flowchartsData)',
]);
