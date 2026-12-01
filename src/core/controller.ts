import type { DataFrame } from '@grafana/data';
import type { FlowchartingOptions, TFlowchartData, TIRulesHandlerData, TPropertieKey, TSourceTypeKeys } from '../types';
import { log, ReplaceVariablesFn } from './globals';
import XGraph, { type GraphPalette } from './graph';
import { getStoredLabels, type CellEdit } from './flowchart';
import { HoverState, MetricHandler } from './metrics';
import { Rule, RulesHandler } from './rules';
import { State, StateHandler } from './states';
import { t } from '../i18n';
import { shapeCoordinates } from './geo';

type Listener = () => void;

/** Shape clicked in the diagram; seq grows with every click (the same shape can be clicked again) */
export interface CellFocus {
  cellId: string;
  seq: number;
}

export interface MapBinding {
  matchBy: 'label' | 'id' | 'property' | 'rule';
  /** shape property with the host name (matchBy 'property') */
  property: string;
  /** shape properties with the latitude and longitude (placement independent of the host) */
  latProperty?: string;
  lonProperty?: string;
  /** called when the coordinates found in the properties of the shapes change (initial fit) */
  onShapePoints?: (points: Array<{ name: string; lat: number; lon: number }>) => void;
  /** normalized host name -> coordinates */
  locations: Map<string, { name: string; lat: number; lon: number }>;
  /** pixel of a coordinate in the panel, null when the map is not rendered yet */
  project: (lat: number, lon: number) => [number, number] | null;
  /** current view of the map (editor: "Use current view") */
  getView: () => { lat: number; lon: number; zoom: number } | null;
  /** pixel offset of the shapes moved by the user from their host position, by cell id */
  offsets: Record<string, [number, number]>;
}

export interface MapStatus {
  locations: number;
  placed: number;
  /** shapes placed by their own latitude/longitude properties (not counted in placed) */
  placedByProperty: number;
  /** hosts with coordinates and no shape */
  unmatched: string[];
  error: string | null;
}

export interface SourceDefinition {
  type: TSourceTypeKeys;
  content: string;
}

/**
 * Glue between the React panel / editors and the mxGraph objects.
 * Replaces FlowchartCtrl + FlowchartHandler of 0.9.0 (one controller per panel instance).
 */
export class FlowchartingController {
  container: HTMLDivElement;
  xgraph: XGraph | undefined;
  stateHandler: StateHandler | undefined;
  rulesHandler: RulesHandler;
  metricHandler: MetricHandler;
  hover = new HoverState();
  display: TFlowchartData | undefined;
  sourceError: string | null = null;
  private listeners = new Set<Listener>();
  private replaceFn: ReplaceVariablesFn = (t) => t;
  private timeZone: string | undefined;
  private rulesData: TIRulesHandlerData = { rulesData: [] };
  private frames: DataFrame[] = [];
  private destroyed = false;
  private mappingCancel: (() => void) | null = null;
  private mappingToken = 0;
  private lastLoad: { source: SourceDefinition; display: TFlowchartData; palette: GraphPalette | null } | null = null;
  /** layout edition in the panel (move/resize/labels) */
  private editing = false;
  private plainWheelZoom = false;
  private mapBinding: MapBinding | null = null;
  mapStatus: MapStatus | null = null;
  private mapError: string | null = null;
  private mapOffsets: Record<string, [number, number]> = {};
  private pendingMapOffsets: Record<string, [number, number]> | null = null;
  /** first positioning on the map done for the current graph */
  private mapPrepared = false;
  /** position of the shapes in the definition (saved instead of the map position) */
  private mapOriginal = new Map<string, { x: number; y: number }>();
  /** edges connected to a shape by the map (their loose end was over it) */
  private mapAttachedEdges = new Set<string>();
  /** ids of the shapes placed on a host */
  private mapPlaced = new Set<string>();
  /** coordinates where each placed shape is anchored (host or own properties), by cell id */
  private mapAnchors = new Map<string, { lat: number; lon: number }>();
  private shapePointsKey = '';
  /** pixel of the host of each placed shape when the edition started (offsets are computed against it) */
  private editProjection = new Map<string, [number, number]>();
  /** message for the user about the last edition (changes not saved, edition cancelled) */
  editNotice: string | null = null;
  private editNoticeTimer: number | undefined;
  /** cell id -> name of the first rule applied to it (matchBy 'rule') */
  private mapRuleHosts: Map<string, string> | null = null;

  constructor(container: HTMLDivElement) {
    this.container = container;
    this.metricHandler = new MetricHandler(this.hover);
    this.rulesHandler = new RulesHandler(this.rulesData);
  }

  /* ---------------- listeners (editors) ---------------- */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** shape clicked in the diagram: the rules editor opens the rules that apply to it */
  private focusListeners = new Set<(focus: CellFocus) => void>();
  private focusSeq = 0;

  onCellFocus(listener: (focus: CellFocus) => void): () => void {
    this.focusListeners.add(listener);
    return () => this.focusListeners.delete(listener);
  }

  focusCell(cellId: string) {
    // not while the layout is edited in the panel: the clicks select, move and resize shapes
    if (this.destroyed || this.editing || this.focusListeners.size === 0) {
      return;
    }
    this.focusSeq += 1;
    const focus: CellFocus = { cellId, seq: this.focusSeq };
    this.focusListeners.forEach((l) => {
      try {
        l(focus);
      } catch (e) {
        log.error('focus listener error', e);
      }
    });
  }

  /** Indexes of the rules that apply to a shape (the states the rules were computed on) */
  getRulesForCell(cellId: string): number[] {
    const result: number[] = [];
    this.rulesHandler.getRules().forEach((rule, index) => {
      if (rule.states.has(cellId)) {
        result.push(index);
      }
    });
    return result;
  }

  /** id or text of a shape, as the mappings read it (null when the shape is unknown) */
  getCellProp(prop: TPropertieKey, cellId: string): string | null {
    return this.stateHandler?.getState(cellId)?.getCellProp(prop) ?? null;
  }

  private notify() {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch (e) {
        log.error('listener error', e);
      }
    });
  }

  /* ---------------- context ---------------- */
  setReplaceVariables(fn: ReplaceVariablesFn) {
    this.replaceFn = fn;
  }

  replaceVariables(text: string): string {
    try {
      return this.replaceFn(text);
    } catch (error) {
      return text;
    }
  }

  setTimeZone(timeZone: string | undefined) {
    if (this.timeZone !== timeZone) {
      this.timeZone = timeZone;
      this.rulesHandler = new RulesHandler(this.rulesData, { timeZone });
    }
  }

  /* ---------------- source ---------------- */
  /** (Re)creates the graph from a source already resolved (variables replaced, downloaded) */
  loadSource(source: SourceDefinition, display: TFlowchartData, palette: GraphPalette | null = null) {
    if (this.destroyed) {
      return;
    }
    this.cancelMapping();
    // a reload (other source, variables...) ends the layout edition without saving
    if (this.editing) {
      this.setEditNotice(t('Edit in panel was cancelled because the diagram was reloaded (panel options, source or dashboard variables changed): the changes were not saved'));
    }
    this.editing = false;
    this.lastLoad = { source, display, palette };
    this.mapPrepared = false;
    this.mapOriginal.clear();
    this.mapAttachedEdges.clear();
    this.mapPlaced.clear();
    this.mapAnchors.clear();
    this.shapePointsKey = '';
    this.mapRuleHosts = null;
    this.destroyGraph();
    this.display = display;
    this.sourceError = null;
    this.container.innerHTML = '';
    if (!source.content || source.content.trim().length === 0) {
      this.sourceError = t('Source content empty, graph not defined');
      this.notify();
      return;
    }
    try {
      const xgraph = new XGraph(this.container, source.type, source.content, palette);
      xgraph.mapMode = !!this.mapBinding;
      xgraph.onCellClick = (cell) => this.focusCell(String(cell.id));
      xgraph.plainWheelZoom = this.plainWheelZoom;
      xgraph.allowDrawio(!!display.allowDrawio);
      xgraph.enableAnim(!!display.enableAnim);
      this.xgraph = xgraph;
      this.applyDisplayValues(display);
      xgraph.drawGraph();
      if (xgraph.drawError) {
        this.sourceError = xgraph.drawError;
      }
      this.stateHandler = new StateHandler(xgraph, (t) => this.replaceVariables(t));
    } catch (error: any) {
      log.error('Unable to initialize graph', error);
      this.sourceError = t('Unable to initialize graph: {error}', { error: error && error.message ? error.message : String(error) });
      this.destroyGraph();
    }
    this.updateRuleStates();
    this.refreshStates();
    this.applyOptions();
  }

  private applyDisplayValues(display: TFlowchartData) {
    const xg = this.xgraph;
    if (!xg) {
      return;
    }
    xg.scale = !!display.scale;
    xg.center = !!display.center;
    xg.grid = !!display.grid;
    xg.tooltip = !!display.tooltip;
    xg.lock = !!display.lock;
    xg.zoomPercent = display.zoom;
    xg.bgColor = display.bgColor;
  }

  /** Display options that do not need a reload of the source */
  setDisplay(display: TFlowchartData) {
    this.display = display;
    if (this.xgraph) {
      this.xgraph.allowDrawio(!!display.allowDrawio);
      this.xgraph.enableAnim(!!display.enableAnim);
      this.applyDisplayValues(display);
      this.applyOptions();
    }
  }

  applyOptions() {
    if (this.xgraph && !this.destroyed) {
      try {
        this.xgraph.applyGraph();
      } catch (error) {
        log.error('applyOptions', error);
      }
      this.positionMapCells();
    }
    this.notify();
  }

  /* ---------------- map background ---------------- */
  /** null: no map (the diagram is reloaded to restore the positions of the shapes) */
  setMapBinding(binding: MapBinding | null) {
    const had = !!this.mapBinding;
    this.mapBinding = binding;
    this.shapePointsKey = '';
    if (binding) {
      this.mapOffsets = { ...binding.offsets };
    }
    if (!binding) {
      this.mapStatus = null;
      this.mapError = null;
    }
    if (had && !binding && this.lastLoad && !this.destroyed) {
      const { source, display, palette } = this.lastLoad;
      this.loadSource(source, this.display ?? display, palette);
      return;
    }
    if (this.xgraph) {
      this.xgraph.mapMode = !!binding;
    }
    this.applyOptions();
  }

  setMapError(error: string | null) {
    if (this.mapError !== error) {
      this.mapError = error;
      if (this.mapStatus) {
        this.mapStatus = { ...this.mapStatus, error };
      }
      this.notify();
    }
  }

  getMapView() {
    return this.mapBinding ? this.mapBinding.getView() : null;
  }

  /** Host name of a shape (normalized), '' when it is not a host candidate */
  private mapKeyOf(cell: any): string {
    const b = this.mapBinding;
    const xg = this.xgraph;
    if (!b || !xg) {
      return '';
    }
    const id = String(cell.id);
    let name = '';
    if (b.matchBy === 'id') {
      name = id;
    } else if (b.matchBy === 'property') {
      const v = cell.value;
      name = v && typeof v === 'object' && v.nodeType === 1 ? v.getAttribute(b.property) ?? '' : '';
    } else if (b.matchBy === 'rule') {
      if (!this.mapRuleHosts) {
        const hosts = new Map<string, string>();
        this.rulesHandler.getRules().forEach((rule) => {
          const alias = (rule.data.host || rule.data.alias || '').trim();
          if (alias) {
            rule.states.forEach((_state, cellId) => {
              if (!hosts.has(String(cellId))) {
                hosts.set(String(cellId), alias);
              }
            });
          }
        });
        this.mapRuleHosts = hosts;
      }
      name = this.mapRuleHosts.get(id) ?? '';
    } else {
      name = xg.originalLabels.get(id) ?? '';
    }
    return name.trim().toLowerCase();
  }

  /**
   * Once per graph: remembers the stored positions and connects the loose ends of edges drawn
   * over a shape (not connected in draw.io), so that they follow the shape on the map.
   */
  private prepareMap() {
    const xg = this.xgraph!;
    const model = xg.graph.getModel();
    const root = model.getRoot();
    const vertices: any[] = [];
    Object.values(model.cells || {}).forEach((cell: any) => {
      const parent = model.getParent(cell);
      if (model.isVertex(cell) && cell.geometry && parent && model.getParent(parent) === root) {
        vertices.push(cell);
        this.mapOriginal.set(String(cell.id), { x: cell.geometry.x, y: cell.geometry.y });
      }
    });
    const tolerance = 12;
    model.beginUpdate();
    try {
      Object.values(model.cells || {}).forEach((edge: any) => {
        const parent = model.getParent(edge);
        if (!model.isEdge(edge) || !edge.geometry || !parent || model.getParent(parent) !== root) {
          return;
        }
        [true, false].forEach((isSource) => {
          if (model.getTerminal(edge, isSource)) {
            return;
          }
          const pt = edge.geometry.getTerminalPoint(isSource);
          if (!pt) {
            return;
          }
          let best: any = null;
          let bestArea = Infinity;
          vertices.forEach((v) => {
            const g = v.geometry;
            const inside =
              pt.x >= g.x - tolerance && pt.x <= g.x + g.width + tolerance && pt.y >= g.y - tolerance && pt.y <= g.y + g.height + tolerance;
            if (inside && g.width * g.height < bestArea) {
              best = v;
              bestArea = g.width * g.height;
            }
          });
          if (best) {
            model.setTerminal(edge, best, isSource);
            const ng = edge.geometry.clone();
            ng.setTerminalPoint(null, isSource);
            model.setGeometry(edge, ng);
            this.mapAttachedEdges.add(String(edge.id));
          }
        });
      });
    } finally {
      model.endUpdate();
    }
    this.mapPrepared = true;
  }

  /** Coordinates of the latitude/longitude properties of a shape (null: none or not valid) */
  private cellOwnCoordinates(cell: any): { name: string; lat: number; lon: number } | null {
    const b = this.mapBinding;
    const v = cell.value;
    if (!b || !b.latProperty || !b.lonProperty || !v || typeof v !== 'object' || v.nodeType !== 1) {
      return null;
    }
    const c = shapeCoordinates((n) => v.getAttribute(n), b.latProperty, b.lonProperty);
    return c ? { name: String(cell.id), ...c } : null;
  }

  /** Places the shapes whose label (or id) is a host name at the coordinates of the host */
  positionMapCells() {
    const b = this.mapBinding;
    const xg = this.xgraph;
    if (!b || !xg || !xg.graph || this.editing || this.destroyed) {
      return;
    }
    const g = xg.graph;
    const model = g.getModel();
    const view = g.view;
    if (view.scale !== 1 || view.translate.x !== 0 || view.translate.y !== 0) {
      view.scaleAndTranslate(1, 0, 0);
    }
    if (!this.mapPrepared) {
      this.prepareMap();
    }
    const placed = new Set<string>();
    const placedIds = new Set<string>();
    const anchors = new Map<string, { lat: number; lon: number }>();
    const shapePoints: Array<{ name: string; lat: number; lon: number }> = [];
    let byProperty = 0;
    model.beginUpdate();
    try {
      Object.values(model.cells || {}).forEach((cell: any) => {
        if (!model.isVertex(cell) || !this.mapOriginal.has(String(cell.id))) {
          return;
        }
        const own = this.cellOwnCoordinates(cell);
        if (own) {
          shapePoints.push({ name: String(cell.id), lat: own.lat, lon: own.lon });
        }
        const key = own ? '' : this.mapKeyOf(cell);
        const loc = own ?? (key ? b.locations.get(key) : undefined);
        const geo = cell.geometry;
        if (!loc || !geo) {
          return;
        }
        const px = b.project(loc.lat, loc.lon);
        if (!px) {
          return;
        }
        if (own) {
          byProperty++;
        } else {
          placed.add(key);
        }
        placedIds.add(String(cell.id));
        anchors.set(String(cell.id), { lat: loc.lat, lon: loc.lon });
        const offset = this.mapOffsets[String(cell.id)] ?? [0, 0];
        const x = Math.round(px[0] + offset[0] - geo.width / 2);
        const y = Math.round(px[1] + offset[1] - geo.height / 2);
        if (geo.x !== x || geo.y !== y) {
          const ng = geo.clone();
          ng.x = x;
          ng.y = y;
          model.setGeometry(cell, ng);
        }
      });
      // the bends of the edges between hosts have no meaning on the map: straight edges
      Object.values(model.cells || {}).forEach((edge: any) => {
        if (!model.isEdge(edge) || !edge.geometry || !edge.geometry.points || edge.geometry.points.length === 0) {
          return;
        }
        const src = model.getTerminal(edge, true);
        const trg = model.getTerminal(edge, false);
        if ((src && placedIds.has(String(src.id))) || (trg && placedIds.has(String(trg.id)))) {
          const ng = edge.geometry.clone();
          ng.points = null;
          model.setGeometry(edge, ng);
        }
      });
    } finally {
      model.endUpdate();
    }
    this.mapPlaced = placedIds;
    this.mapAnchors = anchors;
    const pointsKey = JSON.stringify(shapePoints);
    if (pointsKey !== this.shapePointsKey) {
      this.shapePointsKey = pointsKey;
      b.onShapePoints?.(shapePoints);
    }
    const unmatched = [...b.locations.entries()].filter(([k]) => !placed.has(k)).map(([, v]) => v.name);
    const status: MapStatus = { locations: b.locations.size, placed: placed.size, placedByProperty: byProperty, unmatched, error: this.mapError };
    const prev = this.mapStatus;
    this.mapStatus = status;
    if (!prev || prev.placed !== status.placed || prev.placedByProperty !== status.placedByProperty || prev.locations !== status.locations || prev.unmatched.join('|') !== unmatched.join('|')) {
      this.notify();
    }
  }

  /** Offsets of the shapes moved on the map during the last saved edition (null: none) */
  takeMapOffsets(): Record<string, [number, number]> | null {
    const result = this.pendingMapOffsets;
    this.pendingMapOffsets = null;
    return result;
  }

  /**
   * On the map, moving a host shape changes its offset from the host (saved in the options),
   * not its position in the definition (which keeps the stored x/y; width/height are saved).
   */
  private mapEditsToOffsets(edits: CellEdit[]): CellEdit[] {
    const b = this.mapBinding;
    const xg = this.xgraph;
    if (!b || !xg) {
      return edits;
    }
    const model = xg.graph.getModel();
    const offsets = { ...this.mapOffsets };
    let changed = false;
    const droppedEdges: string[] = [];
    const result: CellEdit[] = [];
    edits.forEach((edit) => {
      if (this.mapAttachedEdges.has(edit.id) && edit.geometry) {
        // its stored loose end would be lost: keep only the label change
        droppedEdges.push(edit.id);
        if (edit.value !== undefined) {
          result.push({ id: edit.id, value: edit.value });
        }
        return;
      }
      if (!edit.geometry || !this.mapPlaced.has(edit.id)) {
        result.push(edit);
        return;
      }
      const cell = model.getCell(edit.id);
      const loc = this.mapAnchors.get(edit.id);
      // the view of the map may have changed during the edition (resize): use the projection of its start
      const px = this.editProjection.get(edit.id) ?? (loc ? b.project(loc.lat, loc.lon) : null);
      const orig = this.mapOriginal.get(edit.id);
      if (!cell || !cell.geometry || !px || !orig) {
        result.push(edit);
        return;
      }
      const geo = cell.geometry;
      const dx = Math.round(geo.x + geo.width / 2 - px[0]);
      const dy = Math.round(geo.y + geo.height / 2 - px[1]);
      const prev = this.mapOffsets[edit.id] ?? [0, 0];
      if (dx !== prev[0] || dy !== prev[1]) {
        changed = true;
        if (dx === 0 && dy === 0) {
          delete offsets[edit.id];
        } else {
          offsets[edit.id] = [dx, dy];
        }
      }
      const doc = new DOMParser().parseFromString(edit.geometry, 'text/xml');
      const el = doc.documentElement;
      el.setAttribute('x', String(orig.x));
      el.setAttribute('y', String(orig.y));
      result.push({ ...edit, geometry: new XMLSerializer().serializeToString(el) });
    });
    if (changed) {
      this.mapOffsets = offsets;
      this.pendingMapOffsets = offsets;
    }
    if (droppedEdges.length > 0) {
      this.setEditNotice(t('Not saved: the shape of edges connected by the map ({edges}). Edit them with the map off or in draw.io', { edges: droppedEdges.join(', ') }));
    }
    return result;
  }

  /* ---------------- rules ---------------- */
  setRules(rulesData: TIRulesHandlerData) {
    this.rulesData = rulesData;
    // states of the previous rules must be restored before new rules apply
    this.rulesHandler.getRules().forEach((rule) => rule.states.forEach((s) => s.unsetState()));
    this.rulesHandler = new RulesHandler(rulesData, { timeZone: this.timeZone });
    this.updateRuleStates();
    this.refreshStates();
  }

  private updateRuleStates() {
    this.mapRuleHosts = null;
    if (!this.stateHandler) {
      return;
    }
    this.rulesHandler.getRules().forEach((rule) => {
      rule.states = this.stateHandler!.getStatesForRule(rule);
      rule.states.forEach((state) => state.unsetState());
    });
  }

  /* ---------------- data ---------------- */
  setData(frames: DataFrame[]) {
    this.frames = frames || [];
    this.metricHandler.initData(this.frames);
    this.refreshStates();
  }

  setHover(timestamp: number | undefined) {
    const prev = this.hover.timestamp;
    if (prev === timestamp) {
      return;
    }
    this.hover.set(timestamp);
    this.refreshStates();
  }

  /** setStates + applyStates of 0.9.0 */
  refreshStates() {
    if (this.destroyed) {
      return;
    }
    if (this.editing) {
      // the rules are paused while editing: the original diagram is shown and edited
      this.notify();
      return;
    }
    if (this.stateHandler && this.xgraph) {
      const graph = this.xgraph.graph;
      try {
        this.stateHandler.setStates(this.rulesHandler.getRules(), this.metricHandler.getMetrics());
        graph.getModel().beginUpdate();
        try {
          this.stateHandler.applyStates();
        } finally {
          graph.getModel().endUpdate();
        }
        // size events restore the stored position of the shapes
        this.positionMapCells();
      } catch (error) {
        log.error('refreshStates', error);
      }
    }
    this.notify();
  }

  /* ---------------- editor helpers ---------------- */
  isReady(): boolean {
    return !!this.xgraph && !!this.stateHandler;
  }

  /** Shapes of the diagram with their id and (original) text; read-only */
  getCells(): Array<{ id: string; text: string }> {
    const result: Array<{ id: string; text: string }> = [];
    this.stateHandler?.getStates().forEach((state, id) => result.push({ id, text: state.getCellProp('value') ?? '' }));
    return result;
  }

  getCellNames(prop: TPropertieKey = 'id'): string[] {
    if (!this.xgraph) {
      return [];
    }
    const uniq = new Set(this.xgraph.getOrignalCells(prop));
    return [...uniq].filter((e) => e !== undefined && e !== null && String(e).length > 0).map(String);
  }

  getMetricNames(): string[] {
    return this.metricHandler.getNames('serie');
  }

  getSerieHosts(): string[] {
    return this.metricHandler.getSerieHosts();
  }

  /** Series used by a metric of a rule (after the pattern and the host filter), with their host */
  getRuleSeries(index: number, metric = 1): Array<{ name: string; host: string }> {
    const rule = this.rulesHandler.getRule(index)?.getMetricRule(metric);
    if (!rule) {
      return [];
    }
    return this.metricHandler
      .getMetrics('serie')
      .filter((m) => rule.matchMetric(m))
      .map((m: any) => ({ name: m.getName(), host: String(m.labels?.host ?? m.labels?.hostname ?? m.labels?.host_name ?? '') }));
  }

  getMetricSuggestionsForHost(host: string) {
    return this.metricHandler.getSerieSuggestionsForHost(host);
  }

  getMetricSuggestions(): Array<{ value: string; description?: string }> {
    return this.metricHandler.getSerieSuggestions();
  }

  getFrames(): DataFrame[] {
    return this.frames;
  }

  getTableNames(): string[] {
    return this.metricHandler.getNames('table');
  }

  getColumnsForTable(name: string): string[] {
    return this.metricHandler.getColumnsName(name, 'table');
  }

  hasSeries(): boolean {
    return this.metricHandler.isTypeOf('serie');
  }

  hasTables(): boolean {
    return this.metricHandler.isTypeOf('table');
  }

  getRule(index: number): Rule | undefined {
    return this.rulesHandler.getRule(index);
  }

  highlightRule(index: number) {
    const rule = this.getRule(index);
    if (rule) {
      rule.highlightCells();
    }
  }

  unhighlightRule(index: number) {
    const rule = this.getRule(index);
    if (rule) {
      rule.unhighlightCells();
    }
  }

  selectCells(prop: TPropertieKey, pattern: string, regex = true) {
    if (this.xgraph && pattern) {
      this.xgraph.selectMxCells(prop, pattern, regex);
    }
  }

  unselectCells(prop: TPropertieKey, pattern: string, regex = true) {
    if (this.xgraph && pattern) {
      this.xgraph.unselectMxCells(prop, pattern, regex);
    }
  }

  unhighlightAll() {
    if (this.xgraph) {
      this.xgraph.unhighlightCells();
    }
  }

  /** Next click on a shape of the panel calls back with its id or label */
  /** returns a token (> 0) identifying this pick, or 0 when the graph is not ready */
  startMapping(prop: TPropertieKey, callback: (value: string) => void): number {
    if (!this.xgraph) {
      return 0;
    }
    this.cancelMapping();
    const xg = this.xgraph;
    xg.setMap(
      prop,
      (value) => {
        this.mappingCancel = null;
        callback(value);
        this.notify();
      },
      () => {
        // cancelled with ESC
        this.mappingCancel = null;
        this.notify();
      }
    );
    this.mappingCancel = () => xg.unsetMap();
    try {
      this.container.scrollIntoView({ block: 'nearest' });
    } catch (e) {
      // ignore
    }
    this.notify();
    this.mappingToken += 1;
    return this.mappingToken;
  }

  /** cancels the current pick (only the given one when a token is passed) */
  cancelMapping(token?: number) {
    if (token !== undefined && token !== this.mappingToken) {
      return;
    }
    if (this.mappingCancel) {
      this.mappingCancel();
      this.mappingCancel = null;
      this.notify();
    }
  }

  isMapping(): boolean {
    return !!this.xgraph && this.xgraph.onMapping.active;
  }

  getStates(): State[] {
    if (!this.stateHandler) {
      return [];
    }
    return [...this.stateHandler.getStatesForInspect()].sort((a, b) =>
      String(a.cellId).localeCompare(String(b.cellId), undefined, { numeric: true })
    );
  }

  anonymize() {
    if (this.xgraph) {
      this.xgraph.anonymize();
      this.notify();
    }
  }

  /* ---------------- layout edition ---------------- */
  /**
   * Starts the edition of the diagram in the panel. The rules are paused (original colors/texts).
   * @param storedSource definition as saved in the options (labels with variables stay read-only)
   * @returns an error message, or null
   */
  startLayoutEdit(storedSource: string): string | null {
    const xg = this.xgraph;
    if (!xg || !this.stateHandler || !this.display) {
      return t('The diagram is not loaded');
    }
    if (this.display.type !== 'xml') {
      return t('Only XML diagrams can be edited in the panel (CSV diagrams are generated from the CSV)');
    }
    if (this.display.download) {
      return t('Not available with "Download source": the diagram is not stored in the panel');
    }
    if (this.editing) {
      return null;
    }
    this.cancelMapping();
    const animation = xg.animation;
    xg.animation = false;
    xg.timers.clearAll();
    const graph = xg.graph;
    graph.getModel().beginUpdate();
    try {
      this.stateHandler.getStates().forEach((s) => s.resetState());
    } finally {
      graph.getModel().endUpdate();
    }
    xg.timers.clearAll();
    xg.animation = animation;
    const readOnly = new Set<string>();
    getStoredLabels(storedSource).forEach((label, id) => {
      // the panel shows the label with the variables replaced: saving it would lose them
      // $var, ${var} and [[var]]: the panel shows the replaced value, saving it would lose the variable
      if (label.includes('$') || /\[\[[^\]]+\]\]/.test(label)) {
        readOnly.add(id);
      }
    });
    this.setEditNotice(null);
    this.editProjection.clear();
    if (this.mapBinding) {
      const b = this.mapBinding;
      this.mapPlaced.forEach((id) => {
        const loc = this.mapAnchors.get(id);
        const px = loc ? b.project(loc.lat, loc.lon) : null;
        if (px) {
          this.editProjection.set(id, px);
        }
      });
    }
    xg.onEditChange = () => this.notify();
    xg.startEdit(readOnly);
    this.editing = true;
    this.notify();
    return null;
  }

  /** message shown in the panel for a while */
  private setEditNotice(message: string | null) {
    this.editNotice = message;
    window.clearTimeout(this.editNoticeTimer);
    if (message) {
      this.editNoticeTimer = window.setTimeout(() => {
        this.editNotice = null;
        this.notify();
      }, 20000);
    }
  }

  isEditing(): boolean {
    return this.editing;
  }

  /** view toolbar: zoom in / zoom out around the center of the panel, reset (same as ESC) */
  zoomViewIn() {
    this.xgraph?.zoomStep(true);
  }

  zoomViewOut() {
    this.xgraph?.zoomStep(false);
  }

  resetView() {
    this.xgraph?.resetView();
  }

  /** the view toolbar is only useful without the map (it has its own controls) and outside the layout edition */
  canShowViewToolbar(): boolean {
    return !!this.xgraph && !this.mapBinding && !this.editing;
  }

  private optionsReplacer: ((options: FlowchartingOptions) => void) | undefined;

  /** the panel registers how to replace the whole options (rules + diagrams in one update) */
  setOptionsReplacer(fn: ((options: FlowchartingOptions) => void) | undefined) {
    this.optionsReplacer = fn;
  }

  /** replaces all the options at once; false when the panel did not register the function */
  replaceOptions(options: FlowchartingOptions): boolean {
    if (!this.optionsReplacer) {
      return false;
    }
    this.optionsReplacer(options);
    return true;
  }

  /** the wheel zooms the diagram without Ctrl (panel editor); applied to the current and future graphs */
  setPlainWheelZoom(value: boolean) {
    this.plainWheelZoom = value;
    if (this.xgraph) {
      this.xgraph.plainWheelZoom = value;
    }
  }

  canUndo(): boolean {
    return this.editing && !!this.xgraph && this.xgraph.canUndo();
  }

  canRedo(): boolean {
    return this.editing && !!this.xgraph && this.xgraph.canRedo();
  }

  undo() {
    this.xgraph?.undo();
  }

  redo() {
    this.xgraph?.redo();
  }

  /**
   * Ends the edition.
   * save=true: returns the changes to write in the stored definition (the panel keeps the edited
   * diagram and applies the rules again). save=false: the diagram is reloaded as it was.
   */
  finishLayoutEdit(save: boolean): CellEdit[] {
    const xg = this.xgraph;
    if (!this.editing || !xg) {
      this.editing = false;
      return [];
    }
    let edits: CellEdit[] = [];
    this.pendingMapOffsets = null;
    if (save) {
      xg.commitTextEdit();
      edits = xg.getEdits();
      if (this.mapBinding) {
        edits = this.mapEditsToOffsets(edits);
      }
    }
    xg.stopEdit(!save);
    xg.onEditChange = null;
    this.editing = false;
    if (save && (edits.length > 0 || this.pendingMapOffsets)) {
      this.refreshStates();
      this.applyOptions();
    } else if (this.lastLoad) {
      const { source, display, palette } = this.lastLoad;
      this.loadSource(source, this.display ?? display, palette);
    }
    return edits;
  }

  /* ---------------- lifecycle ---------------- */
  private destroyGraph() {
    if (this.stateHandler) {
      this.stateHandler.getStates().forEach((s) => {
        if (s.tooltipState.tooltipHandler) {
          s.tooltipState.tooltipHandler.destroy();
        }
      });
    }
    if (this.xgraph) {
      this.xgraph.destroyGraph();
    }
    this.xgraph = undefined;
    this.stateHandler = undefined;
  }

  destroy() {
    window.clearTimeout(this.editNoticeTimer);
    this.cancelMapping();
    this.destroyed = true;
    this.destroyGraph();
    this.listeners.clear();
    this.focusListeners.clear();
  }

  isDestroyed() {
    return this.destroyed;
  }
}
