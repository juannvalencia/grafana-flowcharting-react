import { useEffect, useReducer } from 'react';
import { MESSAGES } from './messages';

/**
 * Language of the interface of the plugin (editors and panel messages).
 * The texts of the code are the English ones; MESSAGES gives their translations.
 * The language is a preference of the browser (localStorage), not an option of the dashboard:
 * each user sees the plugin in the language chosen. Default: language of the Grafana user.
 */
export type Lang = 'en' | 'es' | 'fr' | 'pt';

export const LANGS: Array<{ value: Lang; label: string; description: string }> = [
  { value: 'es', label: 'ES', description: 'Español' },
  { value: 'en', label: 'EN', description: 'English' },
  { value: 'fr', label: 'FR', description: 'Français' },
  { value: 'pt', label: 'PT', description: 'Português' },
];

const STORAGE_KEY = 'flowcharting-react-panel.lang';
const listeners = new Set<() => void>();

function isLang(v: any): v is Lang {
  return v === 'en' || v === 'es' || v === 'fr' || v === 'pt';
}

function initialLang(): Lang {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLang(stored)) {
      return stored;
    }
  } catch (e) {
    // storage not available
  }
  try {
    const grafana = String((window as any).grafanaBootData?.user?.language ?? '').toLowerCase();
    const short = grafana.split(/[-_]/)[0];
    if (isLang(short)) {
      return short;
    }
  } catch (e) {
    // ignore
  }
  return 'en';
}

let current: Lang = typeof window !== 'undefined' ? initialLang() : 'en';

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang) {
  if (!isLang(lang) || lang === current) {
    return;
  }
  current = lang;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch (e) {
    // storage not available: the language lasts until the page is reloaded
  }
  listeners.forEach((l) => {
    try {
      l();
    } catch (e) {
      // ignore
    }
  });
}

export function onLangChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-renders the component when the language changes */
export function useLang(): Lang {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => onLangChange(force), []);
  return current;
}

/**
 * Translation of an English text of the interface. {name} placeholders are replaced by vars.
 * Unknown texts (data: names of series, hosts...) are returned unchanged.
 */
export function t(text: string, vars?: Record<string, string | number>, lang: Lang = current): string {
  let result = text;
  if (lang !== 'en') {
    const entry = MESSAGES[text];
    if (entry && entry[lang]) {
      result = entry[lang];
    }
  }
  if (vars) {
    result = result.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
  }
  return result;
}
