import { useEffect, useState } from 'react';
import { paths } from './drawio';

// List of draw.io shape names (static/shapes.txt), used as suggestions for the "Change form" event
let cache: string[] | null = null;
let loading: Promise<string[]> | null = null;

export function loadShapeNames(): Promise<string[]> {
  if (cache) {
    return Promise.resolve(cache);
  }
  if (!loading) {
    loading = fetch(`${paths.static()}shapes.txt`)
      .then((r) => (r.ok ? r.text() : ''))
      .then((text) => {
        cache = text
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
        return cache;
      })
      .catch(() => {
        loading = null;
        return [];
      });
  }
  return loading;
}

export function useShapeNames(): string[] {
  const [names, setNames] = useState<string[]>(cache ?? []);
  useEffect(() => {
    let alive = true;
    if (!cache) {
      loadShapeNames().then((n) => alive && setNames(n));
    }
    return () => {
      alive = false;
    };
  }, []);
  return names;
}
