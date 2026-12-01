/* Data model of the FlowCharting panel.
 * The JSON shape is kept identical to the Angular plugin 0.9.0 so that saved dashboards
 * (panel.rulesData / panel.flowchartsData) can be migrated without transformation. */

export type mxCell = any;
export type mxMouseEvent = any;
export interface MxGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TSelectString {
  text: string;
  value: string;
}

export type TPropertieKey = 'id' | 'value';

export type TStyleColorKeys =
  | 'fillColor'
  | 'strokeColor'
  | 'gradientColor'
  | 'fontColor'
  | 'labelBackgroundColor'
  | 'labelBorderColor'
  | 'imageBorder'
  | 'imageBackground';

export type TStyleEventKeys =
  | 'shape'
  | 'rotation'
  | 'visibility'
  | 'fontSize'
  | 'blink'
  | 'barPos'
  | 'text'
  | 'opacity'
  | 'textOpacity'
  | 'fold'
  | 'height'
  | 'width'
  | 'size'
  | 'image'
  | 'endArrow'
  | 'startArrow'
  | 'flipH'
  | 'flipV'
  | 'class_mxEdgeFlow'
  | 'class_mxEdgeFlowBoth'
  | 'gradientDirection'
  | 'fillColor'
  | 'strokeColor'
  | 'fontColor';

export interface TStyleEventElt {
  text: string;
  value: TStyleEventKeys;
  type: 'number' | 'text' | 'color';
  placeholder: string;
  typeahead?: string;
  default?: any;
}

export type TDirectionKeys = 'v' | 'h';
export type TGraphTypeKeys = 'line' | 'bar';
export type TGraphScaleKeys = 'linear' | 'log';
export type TGraphSizeKeys = '100%' | '100px' | '200px' | '400px';
export type TDioThemeKeys = 'dark' | 'kennedy' | 'minimal' | 'atlas';
export type TValueMappingKeys = 1 | 2;
export type TAggregationKeys =
  | 'first'
  | 'first_notnull'
  | 'current'
  | 'current_notnull'
  | 'min'
  | 'max'
  | 'total'
  | 'avg'
  | 'count'
  | 'delta'
  | 'range'
  | 'diff'
  | 'last_time';
export type TSourceTypeKeys = 'xml' | 'csv';
export type TMetricTypeKeys = 'table' | 'serie';
export type TLinkOnKeys = 'wc' | 'a';
export type TTooltipOn = 'wc' | 'a';
export type TColorOnKeys = 'n' | 'wc' | 'a';
export type TTextOnKeys = 'n' | 'wmd' | 'wc' | 'co';
export type TValueTypeKeys = 'number' | 'string' | 'date';
export type TTextMethodKeys = 'content' | 'pattern' | 'as' | 'anl';
export type TVariableKeys = '_rule' | '_level' | '_value' | '_color' | '_formated';

export interface TGFMapData {
  pattern: string;
  hidden: boolean;
  /** metric of the rule that drives this mapping: 0 = every metric, n = metric n (1 = main metric) */
  metric: number;
}

export interface TShapeMapData extends TGFMapData {
  style: TStyleColorKeys;
  colorOn: TColorOnKeys;
}

export interface TEventMapData extends TGFMapData {
  style: TStyleEventKeys;
  eventOn: number;
  value: string;
}

export interface TTextMapData extends TGFMapData {
  textReplace: TTextMethodKeys;
  textPattern: string;
  textOn: TTextOnKeys;
}

export interface TlinkMapData extends TGFMapData {
  linkUrl: string;
  linkParams: boolean;
  linkOn: TLinkOnKeys;
}

export interface TRangeMapData {
  from: string | undefined;
  to: string | undefined;
  text: string | undefined;
  hidden: boolean;
}

export interface TValueMapData {
  value: string | undefined;
  text: string | undefined;
  hidden: boolean;
}

export interface TIRuleData {
  order: number;
  pattern: string;
  metricType: TMetricTypeKeys;
  alias: string;
  refId: string;
  column: string;
  aggregation: TAggregationKeys;
  unit: string;
  type: TValueTypeKeys;
  hidden: boolean;
  decimals: number | null;
  colors: string[];
  reduce: boolean;
  dateFormat: string;
  thresholds: number[];
  stringThresholds: string[];
  invert: boolean;
  /** series rule: only the series whose host label is the name of the rule */
  hostOnly: boolean;
  /** series rule: only the series of this host (label host of the data source), '' = all */
  host: string;
  gradient: boolean;
  overlayIcon: boolean;
  tooltip: boolean;
  tooltipLabel: string;
  tooltipColors: boolean;
  tooltipOn: TTooltipOn;
  tpDirection: TDirectionKeys;
  tpGraph: boolean;
  tpGraphSize: TGraphSizeKeys;
  tpGraphType: TGraphTypeKeys;
  tpGraphLow: number | null;
  tpGraphHigh: number | null;
  tpGraphScale: TGraphScaleKeys;
  shapeProp: TPropertieKey;
  shapeRegEx: boolean;
  shapeData: TShapeMapData[];
  textProp: TPropertieKey;
  textRegEx: boolean;
  textData: TTextMapData[];
  linkProp: TPropertieKey;
  linkRegEx: boolean;
  linkData: TlinkMapData[];
  eventProp: TPropertieKey;
  eventRegEx: boolean;
  eventData: TEventMapData[];
  mappingType: TValueMappingKeys;
  valueData: TValueMapData[];
  rangeData: TRangeMapData[];
  sanitize: boolean;
  /** main metric (metric 1) not evaluated; the rule itself stays active */
  disabled: boolean;
  /**
   * Additional metrics of the rule (metric 2..n). Each one has its own selection, value,
   * thresholds, tooltip and value mappings; the shape/text/link/event mappings of the rule
   * are shared (each mapping chooses all metrics or one). The main metric stays at the root of
   * the rule, so the JSON of a single-metric rule is the one of 0.9.0.
   */
  metrics: TIRuleMetricData[];
}

/** Keys of a rule that are configured per metric */
export const RULE_METRIC_KEYS = [
  'metricType',
  'pattern',
  'refId',
  'column',
  'aggregation',
  'unit',
  'type',
  'decimals',
  'colors',
  'dateFormat',
  'thresholds',
  'stringThresholds',
  'invert',
  'hostOnly',
  'host',
  'gradient',
  'overlayIcon',
  'tooltip',
  'tooltipLabel',
  'tooltipColors',
  'tooltipOn',
  'tpDirection',
  'tpGraph',
  'tpGraphSize',
  'tpGraphType',
  'tpGraphLow',
  'tpGraphHigh',
  'tpGraphScale',
  'mappingType',
  'valueData',
  'rangeData',
  'sanitize',
  'disabled',
] as const;

export type TRuleMetricKeys = (typeof RULE_METRIC_KEYS)[number];

export type TIRuleMetricData = Pick<TIRuleData, TRuleMetricKeys>;

export interface TIRulesHandlerData {
  rulesData: TIRuleData[];
}

export interface TFlowchartData {
  name: string;
  xml: string;
  csv: string;
  download: boolean;
  type: TSourceTypeKeys;
  url: string;
  zoom: string;
  center: boolean;
  scale: boolean;
  lock: boolean;
  allowDrawio: boolean;
  enableAnim: boolean;
  tooltip: boolean;
  grid: boolean;
  bgColor: string | null;
  /** Background image: URL or data: URI (uploaded file embedded in the dashboard) */
  bgImage: string | null;
  bgImageFit: TBgImageFit;
  /** 0-100 */
  bgImageOpacity: number;
  /** Map background with the shapes placed at the coordinates of the hosts */
  map: TMapOptions;
  /**
   * Colors of the elements without explicit color (text, lines, edge label background):
   * light = viewer of 0.9.0 / draw.io light, dark = draw.io dark, auto = Grafana theme
   */
  colors: TDefaultColorsKeys;
  editorUrl: string;
  editorTheme: string;
}

export type TDefaultColorsKeys = 'light' | 'dark' | 'auto';

export type TMapProvider = 'osm' | 'google' | 'xyz';

export type TMapMatchBy = 'label' | 'id' | 'property' | 'rule';

export interface TMapOptions {
  enabled: boolean;
  provider: TMapProvider;
  /** Google Map Tiles API key (browser key, restrict it by HTTP referrer) */
  googleKey: string;
  googleType: 'roadmap' | 'satellite' | 'terrain';
  /** tile URL template with {x} {y} {z} */
  xyzUrl: string;
  xyzAttribution: string;
  /** refId of the query giving the locations ('' = first table with latitude/longitude columns) */
  query: string;
  /** column names ('' = detected by name) */
  hostField: string;
  latField: string;
  lonField: string;
  /**
   * where the host name of a shape is read: its text, its id, a property of the shape
   * (draw.io Edit Data) or the name of the rules applied to it
   */
  matchBy: TMapMatchBy;
  /** name of the shape property with the host name (matchBy 'property') */
  mapProperty: string;
  /**
   * pasted table of coordinates, one host per line: `host;lat;lon` (also `,` or tab; decimal comma
   * allowed with `;` or tab; empty lines, lines starting with # and a header line are ignored).
   * The rows of the query win over these ones for the same host. Default ''.
   */
  locations: string;
  /**
   * name of the shape property (draw.io Edit Data) with the latitude. A shape with valid
   * latitude and longitude properties is placed there, whatever its host, and takes precedence
   * over the coordinates of its host. Default 'lat'.
   */
  latProperty: string;
  /** name of the shape property with the longitude (see latProperty). Default 'lon'. */
  lonProperty: string;
  /** initial view: fit the hosts, or the center/zoom below */
  fit: boolean;
  centerLat: number;
  centerLon: number;
  zoom: number;
  /** pixel offset from the host position of the shapes moved by the user, by cell id */
  offsets: Record<string, [number, number]>;
}

/** cover: fill and crop, contain: whole image, fill: stretch, tile: repeat */
export type TBgImageFit = 'cover' | 'contain' | 'fill' | 'tile';

export interface TFlowchartHandlerData {
  flowcharts: TFlowchartData[];
}

/** Options persisted in panel.options */
export interface FlowchartingOptions {
  /** version of the data model (plugin version that last saved it) */
  version: string;
  rulesData: TIRulesHandlerData;
  flowchartsData: TFlowchartHandlerData;
}
