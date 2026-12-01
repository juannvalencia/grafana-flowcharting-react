import type { TFlowchartData, TFlowchartHandlerData, TMapOptions, TSourceTypeKeys } from '../types';
import { log, utils } from './globals';
import { DEFAULT_CSV, DEFAULT_XML } from './defaults';
import { t } from '../i18n';

export function getDefaultMapOptions(): TMapOptions {
  return {
    enabled: false,
    provider: 'osm',
    googleKey: '',
    googleType: 'roadmap',
    xyzUrl: '',
    xyzAttribution: '',
    query: '',
    hostField: '',
    latField: '',
    lonField: '',
    matchBy: 'label',
    mapProperty: 'host',
    locations: '',
    latProperty: 'lat',
    lonProperty: 'lon',
    fit: true,
    centerLat: 40.4,
    centerLon: -3.7,
    zoom: 5,
    offsets: {},
  };
}

export function normalizeMapOptions(obj: any): TMapOptions {
  const m = getDefaultMapOptions();
  if (!obj || typeof obj !== 'object') {
    return m;
  }
  m.enabled = !!obj.enabled;
  if (['osm', 'google', 'xyz'].includes(obj.provider)) {
    m.provider = obj.provider;
  }
  if (['roadmap', 'satellite', 'terrain'].includes(obj.googleType)) {
    m.googleType = obj.googleType;
  }
  (['googleKey', 'xyzUrl', 'xyzAttribution', 'query', 'hostField', 'latField', 'lonField'] as const).forEach((k) => {
    if (typeof obj[k] === 'string') {
      m[k] = obj[k];
    }
  });
  if (['label', 'id', 'property', 'rule'].includes(obj.matchBy)) {
    m.matchBy = obj.matchBy;
  }
  if (typeof obj.mapProperty === 'string' && obj.mapProperty.trim().length > 0) {
    m.mapProperty = obj.mapProperty.trim();
  }
  if (typeof obj.locations === 'string') {
    m.locations = obj.locations;
  }
  (['latProperty', 'lonProperty'] as const).forEach((k) => {
    if (typeof obj[k] === 'string' && obj[k].trim().length > 0) {
      m[k] = obj[k].trim();
    }
  });
  if (obj.fit !== undefined) {
    m.fit = !!obj.fit;
  }
  const num = (v: any, min: number, max: number, def: number) => {
    const n = Number(v);
    return v !== null && v !== undefined && v !== '' && isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  m.centerLat = num(obj.centerLat, -85, 85, m.centerLat);
  m.centerLon = num(obj.centerLon, -180, 180, m.centerLon);
  m.zoom = num(obj.zoom, 0, 22, m.zoom);
  if (obj.offsets && typeof obj.offsets === 'object') {
    Object.entries(obj.offsets).forEach(([id, v]: [string, any]) => {
      if (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && isFinite(n))) {
        m.offsets[id] = [v[0], v[1]];
      }
    });
  }
  return m;
}

export function getDefaultFlowchartData(): TFlowchartData {
  return {
    name: 'Main',
    xml: DEFAULT_XML,
    csv: DEFAULT_CSV,
    download: false,
    type: 'xml',
    url: 'http://<YourUrl>/<Your XML/drawio file/api>',
    zoom: '100%',
    center: true,
    scale: true,
    lock: true,
    allowDrawio: false,
    enableAnim: true,
    tooltip: true,
    grid: false,
    bgColor: null,
    bgImage: null,
    bgImageFit: 'cover',
    bgImageOpacity: 100,
    map: getDefaultMapOptions(),
    colors: 'auto',
    editorUrl: 'https://embed.diagrams.net',
    editorTheme: 'dark',
  };
}

const defined = (v: any) => v !== undefined && v !== null;

/** Port of Flowchart.import() (handles 0.3.0 format) */
export function normalizeFlowchartData(obj: any): TFlowchartData {
  const data = getDefaultFlowchartData();
  if (!obj || typeof obj !== 'object') {
    return data;
  }
  if (defined(obj.name)) {
    data.name = String(obj.name);
  }
  if (defined(obj.download)) {
    data.download = !!obj.download;
  }
  // 0.3.0
  if (obj.source && typeof obj.source === 'object') {
    if (obj.source.type) {
      data.type = obj.source.type;
    }
    if (obj.source.xml && defined(obj.source.xml.value)) {
      data.xml = obj.source.xml.value;
    }
    if (obj.source.url && defined(obj.source.url.value)) {
      data.url = obj.source.url.value;
    }
  }
  if (obj.options && typeof obj.options === 'object') {
    const o = obj.options;
    if (defined(o.zoom)) {
      data.zoom = o.zoom;
    }
    if (defined(o.center)) {
      data.center = !!o.center;
    }
    if (defined(o.scale)) {
      data.scale = !!o.scale;
    }
    if (defined(o.lock)) {
      data.lock = !!o.lock;
    }
    if (defined(o.tooltip)) {
      data.tooltip = !!o.tooltip;
    }
    if (defined(o.grid)) {
      data.grid = !!o.grid;
    }
    if (defined(o.bgColor)) {
      data.bgColor = o.bgColor;
    }
    data.allowDrawio = false;
  }
  if (obj.type === 'xml' || obj.type === 'csv') {
    data.type = obj.type as TSourceTypeKeys;
  }
  if (typeof obj.xml === 'string' && obj.xml.length > 0) {
    data.xml = obj.xml;
  }
  if (typeof obj.csv === 'string' && obj.csv.length > 0) {
    data.csv = obj.csv;
  }
  if (typeof obj.url === 'string' && obj.url.length > 0) {
    data.url = obj.url;
  }
  if (defined(obj.zoom) && obj.zoom !== '') {
    data.zoom = String(obj.zoom);
  }
  ['center', 'scale', 'lock', 'allowDrawio', 'enableAnim', 'tooltip', 'grid'].forEach((k) => {
    if (defined(obj[k])) {
      (data as any)[k] = !!obj[k];
    }
  });
  if (obj.bgColor !== undefined) {
    data.bgColor = obj.bgColor ? String(obj.bgColor) : null;
  }
  if (typeof obj.bgImage === 'string' && obj.bgImage.length > 0) {
    data.bgImage = obj.bgImage;
  }
  if (['cover', 'contain', 'fill', 'tile'].includes(obj.bgImageFit)) {
    data.bgImageFit = obj.bgImageFit;
  }
  if (defined(obj.bgImageOpacity) && isFinite(Number(obj.bgImageOpacity))) {
    data.bgImageOpacity = Math.min(100, Math.max(0, Number(obj.bgImageOpacity)));
  }
  data.map = normalizeMapOptions(obj.map);
  data.colors = ['light', 'dark', 'auto'].includes(obj.colors) ? obj.colors : 'auto';
  if (typeof obj.editorUrl === 'string' && obj.editorUrl.length > 0) {
    data.editorUrl = obj.editorUrl;
  }
  if (typeof obj.editorTheme === 'string' && obj.editorTheme.length > 0) {
    data.editorTheme = obj.editorTheme;
  }
  return data;
}

/** Normalises the flowcharts container (array for <= 0.5.0) */
export function normalizeFlowchartHandlerData(obj: any): TFlowchartHandlerData {
  let list: any[] = [];
  if (Array.isArray(obj)) {
    list = obj;
  } else if (obj && Array.isArray(obj.flowcharts)) {
    list = obj.flowcharts;
  }
  return { flowcharts: list.filter((f) => f && typeof f === 'object').map(normalizeFlowchartData) };
}

/** Source text of a flowchart (without downloading), as stored */
export function getStoredSource(data: TFlowchartData): string {
  return data.type === 'csv' ? data.csv : data.xml;
}

/** Downloads the source of a flowchart when "download" is enabled */
export async function downloadSource(url: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(url, { method: 'GET', mode: 'cors', cache: 'default', signal });
  if (!(response.status >= 200 && response.status <= 299)) {
    throw new Error(t('Error {status} : {text}', { status: response.status, text: response.statusText }));
  }
  return response.text();
}

export const flowchartUtils = {
  minify(xml: string) {
    return utils.minify(xml);
  },
  prettify(xml: string) {
    return utils.prettify(xml);
  },
  decode(xml: string) {
    if (utils.isencoded(xml)) {
      try {
        return utils.decode(xml, true, true, true);
      } catch (error) {
        log.error('Unable to decode', error);
      }
    }
    return xml;
  },
  encode(xml: string) {
    if (!utils.isencoded(xml)) {
      try {
        return utils.encode(xml, true, true, true);
      } catch (error) {
        log.error('Unable to encode', error);
      }
    }
    return xml;
  },
};

/** Change made in the panel (layout edition) to save in the stored definition */
export interface CellEdit {
  id: string;
  /** <mxGeometry> encoded by mxCodec */
  geometry?: string;
  /** new label */
  value?: string;
}

interface ModelLocation {
  doc: Document;
  model: Element;
  /** writes the edited model back in the original format */
  serialize: () => string;
}

/** Finds the <mxGraphModel> shown by the panel (first diagram), keeping the format of the source */
function locateModel(source: string): ModelLocation {
  const parse = (xml: string) => {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) {
      throw new Error(t('Invalid Xml definition'));
    }
    return doc;
  };
  const serializer = new XMLSerializer();
  const isXml = new DOMParser().parseFromString(source, 'text/xml').getElementsByTagName('parsererror').length === 0;
  if (!isXml) {
    // compressed text
    const doc = parse(utils.decode(source, true, true, true));
    return { doc, model: doc.documentElement, serialize: () => utils.encode(serializer.serializeToString(doc), true, true, true) };
  }
  const doc = parse(source);
  const root = doc.documentElement;
  if (root.nodeName === 'mxGraphModel') {
    return { doc, model: root, serialize: () => serializer.serializeToString(doc) };
  }
  if (root.nodeName === 'mxfile') {
    const diagram = root.getElementsByTagName('diagram')[0];
    if (!diagram) {
      throw new Error(t('No diagram in <mxfile>'));
    }
    const inline = diagram.getElementsByTagName('mxGraphModel')[0];
    if (inline) {
      return { doc, model: inline, serialize: () => serializer.serializeToString(doc) };
    }
    const inner = parse(utils.decode((diagram.textContent || '').trim(), true, true, true));
    return {
      doc: inner,
      model: inner.documentElement,
      serialize: () => {
        diagram.textContent = utils.encode(serializer.serializeToString(inner), true, true, true);
        return serializer.serializeToString(doc);
      },
    };
  }
  throw new Error(t('Unsupported root element <{name}>', { name: root.nodeName }));
}

/** Elements of <root> by id: the <mxCell> and its wrapper (<UserObject>/<object>) when there is one */
function cellElements(model: Element): Map<string, { wrapper: Element | null; cell: Element }> {
  const map = new Map<string, { wrapper: Element | null; cell: Element }>();
  const root = model.getElementsByTagName('root')[0];
  if (!root) {
    return map;
  }
  Array.from(root.children).forEach((e) => {
    const id = e.getAttribute('id');
    if (id === null) {
      return;
    }
    if (e.nodeName === 'mxCell') {
      map.set(id, { wrapper: null, cell: e });
    } else {
      const cell = Array.from(e.children).find((c) => c.nodeName === 'mxCell');
      if (cell) {
        map.set(id, { wrapper: e, cell });
      }
    }
  });
  return map;
}

/** Labels of the stored definition (before variables are replaced), by cell id */
export function getStoredLabels(source: string): Map<string, string> {
  const result = new Map<string, string>();
  try {
    const { model } = locateModel(source);
    cellElements(model).forEach(({ wrapper, cell }, id) => {
      result.set(id, (wrapper ? wrapper.getAttribute('label') : cell.getAttribute('value')) ?? '');
    });
  } catch (e) {
    // invalid source: nothing editable
  }
  return result;
}

/**
 * Writes the positions, sizes and labels changed in the panel into the stored definition.
 * Only the given cells are touched, so the colors/texts applied by the rules are never saved.
 * Returns the new source and the ids not found in it.
 */
export function applyCellEdits(source: string, edits: CellEdit[]): { source: string; missing: string[] } {
  const loc = locateModel(source);
  const cells = cellElements(loc.model);
  const missing: string[] = [];
  edits.forEach((edit) => {
    const found = cells.get(edit.id);
    if (!found) {
      missing.push(edit.id);
      return;
    }
    if (edit.geometry) {
      const parsed = new DOMParser().parseFromString(edit.geometry, 'text/xml');
      if (parsed.getElementsByTagName('parsererror').length > 0 || parsed.documentElement.nodeName !== 'mxGeometry') {
        throw new Error(t('Invalid geometry for cell {id}', { id: edit.id }));
      }
      const geo = loc.doc.importNode(parsed.documentElement, true) as Element;
      geo.setAttribute('as', 'geometry');
      const old = Array.from(found.cell.children).find((c) => c.nodeName === 'mxGeometry' && c.getAttribute('as') === 'geometry');
      if (old) {
        found.cell.replaceChild(geo, old);
      } else {
        found.cell.appendChild(geo);
      }
    }
    if (edit.value !== undefined) {
      if (found.wrapper) {
        found.wrapper.setAttribute('label', edit.value);
      } else {
        found.cell.setAttribute('value', edit.value);
      }
    }
  });
  return { source: loc.serialize(), missing };
}

/**
 * Renames the ids of cells in a stored definition (and the references to them).
 * Works on the stored source, not on the displayed model, so that the colors/texts
 * applied by the rules are not saved in the definition.
 */
export function renameCellIds(source: string, renames: Array<{ from: string; to: string }>): string {
  const xml = utils.isencoded(source) ? utils.decode(source, true, true, true) : source;
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error(t('Invalid Xml definition'));
  }
  const map = new Map(renames.filter((r) => r.from !== r.to && r.to.length > 0).map((r) => [r.from, r.to]));
  const existing = new Set<string>();
  const cells = Array.from(doc.getElementsByTagName('*')).filter((e) => e.hasAttribute('id') && e.closest('root'));
  cells.forEach((e) => existing.add(e.getAttribute('id') as string));
  const targets = new Set<string>();
  map.forEach((to, from) => {
    if (targets.has(to)) {
      throw new Error(t('Id "{id}" is used twice', { id: to }));
    }
    targets.add(to);
    if (existing.has(to) && !map.has(to)) {
      throw new Error(t('Id "{id}" already exists', { id: to }));
    }
  });
  const all = Array.from(doc.getElementsByTagName('*'));
  all.forEach((e) => {
    ['id', 'parent', 'source', 'target'].forEach((attr) => {
      const v = e.getAttribute(attr);
      if (v !== null && map.has(v) && (attr !== 'id' || e.closest('root'))) {
        e.setAttribute(attr, map.get(v) as string);
      }
    });
  });
  return new XMLSerializer().serializeToString(doc);
}
