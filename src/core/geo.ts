import type { DataFrame, Field } from '@grafana/data';
import type { TMapOptions } from '../types';
import { t } from '../i18n';

export interface GeoPoint {
  name: string;
  lat: number;
  lon: number;
}

export interface GeoLocations {
  points: GeoPoint[];
  /** host name (trimmed, lower case) -> point */
  byName: Map<string, GeoPoint>;
  /** refId of the frame used */
  refId: string | null;
  error: string | null;
  /** 1-based numbers of the lines of the pasted table (options.locations) that are not valid */
  invalidLines: number[];
}

export interface ParsedLocations {
  points: GeoPoint[];
  /** 1-based numbers of the invalid lines */
  invalid: number[];
}

const LAT_RE = /^(.*[_\s.])?(lat|latitude|latitud)$/i;
const LON_RE = /^(.*[_\s.])?(lon|lng|long|longitude|longitud)$/i;
const HOST_RE = /^(.*[_\s.])?(host|hostname|host_name|name|visible_name|nombre)$/i;

export function normalizeHostName(name: string): string {
  return String(name ?? '').trim().toLowerCase();
}

function fieldNames(field: Field): string[] {
  const names = [field.name];
  if (field.config?.displayName) {
    names.push(field.config.displayName);
  }
  if ((field.state as any)?.displayName) {
    names.push((field.state as any).displayName);
  }
  return names.filter((n) => typeof n === 'string' && n.length > 0);
}

function findField(frame: DataFrame, wanted: string, re: RegExp, exclude: Field[] = []): Field | undefined {
  const candidates = frame.fields.filter((f) => !exclude.includes(f));
  if (wanted) {
    const w = wanted.trim().toLowerCase();
    return candidates.find((f) => fieldNames(f).some((n) => n.toLowerCase() === w));
  }
  return candidates.find((f) => fieldNames(f).some((n) => re.test(n.trim())));
}

/** Parses a coordinate stored as number or text ("40.41", "40,41") */
export function parseCoordinate(value: any, limit: number): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const n = typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'));
  if (!isFinite(n) || Math.abs(n) > limit) {
    return null;
  }
  return n;
}

function isNumberText(text: string): boolean {
  const s = text.trim().replace(',', '.');
  return s !== '' && isFinite(Number(s));
}

/**
 * Parses a pasted table with one host per line: `host;lat;lon`. The separator is ';' , tab or ','
 * (the comma only when the line has exactly three fields, so that decimal commas stay possible
 * with ';' or tab). Empty lines and lines starting with # are ignored, as is a first line whose
 * latitude and longitude are not numbers (header). The last line of a host wins.
 */
export function parseLocationsText(text: string): ParsedLocations {
  const result: ParsedLocations = { points: [], invalid: [] };
  const byKey = new Map<string, GeoPoint>();
  let dataLines = 0;
  String(text ?? '')
    .split(/\r\n|\r|\n/)
    .forEach((raw, index) => {
      const line = raw.trim();
      if (!line || line.startsWith('#')) {
        return;
      }
      const sep = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',';
      const parts = line.split(sep).map((p) => p.trim());
      while (parts.length > 3 && parts[parts.length - 1] === '') {
        parts.pop();
      }
      dataLines++;
      if (parts.length !== 3 || !parts[0]) {
        result.invalid.push(index + 1);
        return;
      }
      const la = parseCoordinate(parts[1], 90);
      const lo = parseCoordinate(parts[2], 180);
      if (la === null || lo === null) {
        // optional header: the first data line without numbers
        if (!(dataLines === 1 && !isNumberText(parts[1]) && !isNumberText(parts[2]))) {
          result.invalid.push(index + 1);
        }
        return;
      }
      byKey.set(normalizeHostName(parts[0]), { name: parts[0], lat: la, lon: lo });
    });
  result.points = [...byKey.values()];
  return result;
}

/**
 * Coordinates stored in the properties of a shape (draw.io Edit Data). `getAttr` reads a
 * property (null when absent). Null unless both are valid coordinates.
 */
export function shapeCoordinates(getAttr: (name: string) => string | null | undefined, latProperty: string, lonProperty: string): { lat: number; lon: number } | null {
  if (!latProperty || !lonProperty) {
    return null;
  }
  const la = parseCoordinate(getAttr(latProperty) ?? null, 90);
  const lo = parseCoordinate(getAttr(lonProperty) ?? null, 180);
  return la === null || lo === null ? null : { lat: la, lon: lo };
}

/** Field names of the frames (for the suggestions of the editor) */
export function getFrameFieldNames(frames: DataFrame[], refId: string): string[] {
  const set = new Set<string>();
  frames
    .filter((f) => !refId || f.refId === refId)
    .forEach((f) => f.fields.forEach((field) => fieldNames(field).forEach((n) => set.add(n))));
  return [...set];
}

/**
 * Host coordinates from the query (see below) and from the pasted table (options.locations);
 * the rows of the query win over the pasted ones for the same host.
 */
export function extractLocations(frames: DataFrame[], options: TMapOptions): GeoLocations {
  const result = extractQueryLocations(frames, options);
  const pasted = parseLocationsText(options.locations ?? '');
  result.invalidLines = pasted.invalid;
  if (pasted.points.length > 0) {
    pasted.points.forEach((p) => {
      const key = normalizeHostName(p.name);
      if (!result.byName.has(key)) {
        result.byName.set(key, p);
        result.points.push(p);
      }
    });
    result.error = null;
  }
  return result;
}

/**
 * Host coordinates from the result of a query: one row per host with a host column,
 * a latitude column and a longitude column (e.g. SQL on the Zabbix host_inventory table).
 */
function extractQueryLocations(frames: DataFrame[], options: TMapOptions): GeoLocations {
  const result: GeoLocations = { points: [], byName: new Map(), refId: null, error: null, invalidLines: [] };
  const candidates = (frames || []).filter((f) => !options.query || f.refId === options.query);
  if (candidates.length === 0) {
    result.error = options.query
      ? `No data for the query ${options.query}`
      : 'No data: add a query returning host, latitude and longitude columns';
    return result;
  }
  for (const frame of candidates) {
    const lat = findField(frame, options.latField, LAT_RE);
    const lon = findField(frame, options.lonField, LON_RE, lat ? [lat] : []);
    if (!lat || !lon) {
      continue;
    }
    let host = findField(frame, options.hostField, HOST_RE, [lat, lon]);
    if (!host && !options.hostField) {
      host = frame.fields.find((f) => f !== lat && f !== lon && f.type === 'string');
    }
    if (!host) {
      continue;
    }
    result.refId = frame.refId ?? null;
    for (let i = 0; i < frame.length; i++) {
      const name = String(host.values[i] ?? '').trim();
      const la = parseCoordinate(lat.values[i], 90);
      const lo = parseCoordinate(lon.values[i], 180);
      if (!name || la === null || lo === null) {
        continue;
      }
      const point = { name, lat: la, lon: lo };
      const key = normalizeHostName(name);
      if (result.byName.has(key)) {
        result.points = result.points.filter((p) => normalizeHostName(p.name) !== key);
      }
      result.byName.set(key, point);
      result.points.push(point);
    }
    if (result.points.length === 0) {
      result.error = t('The query has no row with a valid latitude and longitude');
    }
    return result;
  }
  const wanted = [options.hostField, options.latField, options.lonField].filter((s) => s).join(', ');
  result.error = wanted
    ? `Columns not found: ${wanted}`
    : 'No table with latitude and longitude columns (names like lat/latitude and lon/lng/longitude)';
  return result;
}
