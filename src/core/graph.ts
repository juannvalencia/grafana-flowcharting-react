import chroma from 'chroma-js';
import type { mxCell, MxGeometry, TPropertieKey, TSourceTypeKeys, TStyleColorKeys } from '../types';
import { isStyleColor, warnInvalidColor } from './colors';
import { CONSTANTS, GFTimers, log, utils } from './globals';
import * as Drawio from './drawioCustom';
import { t } from '../i18n';

const w = () => window as any;

export interface OnMapping {
  active: boolean;
  prop: TPropertieKey;
  callback: ((value: string) => void) | null;
  onCancel?: (() => void) | null;
}

/**
 * mxGraph wrapper (port of graph_class.ts of 0.9.0)
 */
export default class XGraph {
  container: HTMLDivElement;
  xmlGraph = '';
  csvGraph = '';
  type: TSourceTypeKeys = 'xml';
  graph: any = undefined;
  scale = true;
  tooltip = true;
  lock = true;
  center = true;
  animation = true;
  zoom = false;
  cumulativeZoomFactor = 1;
  grid = false;
  bgColor: string | null = null;
  /** colors of the elements without explicit color (null: stylesheet of the 0.9.0 viewer) */
  palette: GraphPalette | null = null;
  zoomPercent = '100%';
  cells: { id: string[]; value: string[] } = { id: [], value: [] };
  clickBackup: any;
  onMapping: OnMapping = { active: false, prop: 'id', callback: null };
  timers = new GFTimers();
  private listeners: Array<() => void> = [];
  destroyed = false;
  /** map background: the view stays at scale 1 so that model coordinates are map pixels */
  mapMode = false;
  /** labels of the definition (text, before the rules), by cell id */
  originalLabels = new Map<string, string>();
  /** zoom changed with the wheel, panning or double click (ESC restores it) */
  userZoomed = false;
  /** the wheel zooms without Ctrl (panel editor / view panel); set by the panel */
  plainWheelZoom = false;
  /** SPACE is held: dragging pans the view (like Photoshop) */
  private spaceDown = false;
  /** active pan by SPACE + drag */
  private pan: { pointerId: number; x: number; y: number; tx: number; ty: number } | null = null;
  /** blocks the click that follows the end of a pan */
  private panJustEnded = false;

  constructor(container: HTMLDivElement, type: TSourceTypeKeys, definition: string, palette: GraphPalette | null = null) {
    this.container = container;
    this.type = type;
    this.palette = palette;
    this.setDefinition(definition);
    this.initGraph();
  }

  private setDefinition(definition: string) {
    if (this.type === 'xml') {
      this.xmlGraph = XGraph.decodeIfNeeded(definition);
    }
    if (this.type === 'csv') {
      this.csvGraph = definition;
    }
  }

  static decodeIfNeeded(source: string): string {
    if (source && utils.isencoded(source)) {
      return utils.decode(source, true, true, true);
    }
    return source;
  }

  /** Returns an error message, or null when the definition is valid */
  static validateXml(source: string): string | null {
    const { mxUtils, mxCodec, Graph } = w();
    let g: any;
    try {
      if (!source || source.trim().length === 0) {
        return t('Empty definition');
      }
      const xml = XGraph.decodeIfNeeded(source);
      const doc = new DOMParser().parseFromString(xml, 'text/xml');
      if (doc.getElementsByTagName('parsererror').length > 0) {
        return t('Invalid Xml definition');
      }
      if (doc.documentElement.nodeName !== 'mxGraphModel') {
        return t('Invalid Xml definition: root element must be <mxGraphModel> (or a draw.io <mxfile>)');
      }
      XGraph.checkModel(doc);
      if (Graph) {
        const div = document.createElement('div');
        g = new Graph(div);
        const xmlDoc = mxUtils.parseXml(xml);
        const codec = new mxCodec(xmlDoc);
        g.getModel().beginUpdate();
        try {
          codec.decode(xmlDoc.documentElement, g.getModel());
        } finally {
          g.getModel().endUpdate();
        }
      }
      return null;
    } catch (error: any) {
      return t('Invalid Xml definition: {error}', { error: error && error.message ? error.message : String(error) });
    } finally {
      if (g) {
        try {
          g.destroy();
        } catch (e) {
          // ignore
        }
      }
    }
  }

  anonymize() {
    Drawio.anonymize(this.graph);
  }

  private addListener(target: EventTarget, event: string, fn: any, options?: any) {
    target.addEventListener(event, fn, options);
    this.listeners.push(() => target.removeEventListener(event, fn, options));
  }

  initGraph(): this {
    const { Graph } = w();
    // mxGraph/draw.io register some window/document listeners per graph (e.g. resize of the
    // cell editor) that graph.destroy() does not remove: record them to remove them on destroy
    const targets: Array<Window | Document> = [window, document];
    const originals = targets.map((t) => t.addEventListener);
    const ownProps = targets.map((t) => Object.prototype.hasOwnProperty.call(t, 'addEventListener'));
    targets.forEach((t, i) => {
      const original = originals[i];
      (t as any).addEventListener = (type: string, fn: any, options?: any) => {
        this.listeners.push(() => t.removeEventListener(type, fn, options));
        return original.call(t, type, fn, options);
      };
    });
    try {
      this.graph = new Graph(this.container);
    } finally {
      targets.forEach((t, i) => {
        if (ownProps[i]) {
          (t as any).addEventListener = originals[i];
        } else {
          delete (t as any).addEventListener;
        }
      });
    }
    this.graph.setPanning(true);
    applyPaletteToStylesheet(this.graph, this.palette);
    // click on a shape is reported to onCellClick. The viewer does not fire the CLICK event of mxGraph when
    // the graph is locked, so graph.click is wrapped. The pick of "Select the object in the graph"
    // replaces graph.click (setMap) and is not reported.
    const graph = this.graph;
    const originalClick = graph.click;
    this.clickBackup = (me: any) => {
      const cell = me?.getCell?.();
      if (cell) {
        try {
          this.onCellClick?.(cell);
        } catch (error) {
          log.error('onCellClick', error);
        }
      }
      return originalClick.call(graph, me);
    };
    graph.click = this.clickBackup;

    // MOUSEWHEEL zoom (CTRL/ALT + wheel; wheel alone in the panel editor / view panel)
    this.addListener(this.container, 'wheel', (evt: WheelEvent) => this.eventMouseWheel(evt), { passive: false });
    // SPACE + drag: pan the view (capture phase: before the handlers of mxGraph)
    this.addListener(document, 'keydown', (evt: KeyboardEvent) => this.eventSpaceKey(evt, true), true);
    this.addListener(document, 'keyup', (evt: KeyboardEvent) => this.eventSpaceKey(evt, false), true);
    this.addListener(window, 'blur', () => this.endSpacePan());
    this.addListener(this.container, 'pointerdown', (evt: PointerEvent) => this.panPointerDown(evt), true);
    this.addListener(this.container, 'pointermove', (evt: PointerEvent) => this.panPointerMove(evt), true);
    this.addListener(this.container, 'pointerup', (evt: PointerEvent) => this.panPointerEnd(evt), true);
    this.addListener(this.container, 'pointercancel', (evt: PointerEvent) => this.panPointerEnd(evt), true);
    ['mousedown', 'touchstart', 'click', 'dblclick'].forEach((type) =>
      this.addListener(this.container, type, (evt: Event) => this.blockWhilePanning(evt), true)
    );
    // ESC: restore zoom
    // capture phase: other components (tooltips, focus traps) may stop the propagation of Escape
    this.addListener(document, 'keydown', (evt: KeyboardEvent) => this.eventKey(evt), true);
    this.addListener(this.container, 'contextmenu', (e: Event) => e.preventDefault());
    this.graph.dblClick = this.eventDbClick.bind(this);
    // re-apply the CSS classes of events after each redraw of a shape
    const renderer = this.graph.cellRenderer;
    const originalRedraw = renderer.redraw;
    const self = this;
    renderer.redraw = function (state: any) {
      const result = originalRedraw.apply(this, arguments as any);
      try {
        self.applyClasses(state);
      } catch (e) {
        // ignore
      }
      return result;
    };
    return this;
  }

  /** mxCodec silently produces an empty diagram for these definitions */
  static checkModel(xmlDoc: Document) {
    if (!xmlDoc || !xmlDoc.documentElement || xmlDoc.getElementsByTagName('parsererror').length > 0) {
      throw new Error(t('invalid XML'));
    }
    if (xmlDoc.documentElement.nodeName !== 'mxGraphModel') {
      throw new Error(t('root element is <{name}>, <mxGraphModel> expected', { name: xmlDoc.documentElement.nodeName }));
    }
    const seen = new Set<string>();
    const roots = xmlDoc.getElementsByTagName('root');
    if (roots.length > 0) {
      Array.from(roots[0].children).forEach((e) => {
        const id = e.getAttribute('id');
        if (id !== null) {
          if (seen.has(id)) {
            throw new Error(t('duplicate cell id "{id}"', { id }));
          }
          seen.add(id);
        }
      });
    }
  }

  drawError: string | null = null;

  drawGraph(): this {
    const { mxUtils, mxCodec } = w();
    this.drawError = null;
    this.graph.getModel().beginUpdate();
    this.graph.getModel().clear();
    try {
      if (this.type === 'xml') {
        const xmlDoc = mxUtils.parseXml(this.xmlGraph);
        XGraph.checkModel(xmlDoc);
        const codec = new mxCodec(xmlDoc);
        this.graph.model.clear();
        this.graph.view.scale = 1;
        codec.decode(xmlDoc.documentElement, this.graph.getModel());
        const declared = xmlDoc.getElementsByTagName('root')[0]?.children.length ?? 0;
        const decoded = Object.keys(this.graph.getModel().cells || {}).length;
        if (declared > 2 && decoded <= 2) {
          throw new Error(t('no shape could be decoded from the definition'));
        }
        resolveAdaptiveColors(this.graph.getModel(), this.palette);
        this.loadExtFont();
        if (this.graph.updateCssTransform) {
          this.graph.updateCssTransform();
        }
        if (this.graph.selectUnlockedLayer) {
          this.graph.selectUnlockedLayer();
        }
      }
      if (this.type === 'csv') {
        Drawio.importCsv(this.graph, this.csvGraph);
      }
    } catch (error: any) {
      log.error('Error in draw', error);
      this.drawError = t('Unable to draw the diagram: {error}', { error: error && error.message ? error.message : String(error) });
    } finally {
      this.graph.getModel().endUpdate();
      this.cells.id = this.getCurrentCells('id');
      this.cells.value = this.getCurrentCells('value');
      this.originalLabels = this.computeTextLabels();
    }
    if (this.type === 'csv') {
      this.refresh();
    }
    return this;
  }

  /** Text of the labels (HTML labels without their tags) */
  private computeTextLabels(): Map<string, string> {
    const result = new Map<string, string>();
    const cells = this.graph?.getModel().cells || {};
    const parser = new DOMParser();
    Object.keys(cells).forEach((key) => {
      const cell = cells[key];
      let label = this.getLabelCell(cell);
      if (label === null || label === undefined) {
        return;
      }
      label = String(label);
      if (/[<&]/.test(label)) {
        // text/html parsing of a detached document does not run scripts nor load images
        label = parser.parseFromString(label, 'text/html').body.textContent ?? label;
      }
      result.set(String(cell.id), label.replace(/\s+/g, ' ').trim());
    });
    return result;
  }

  loadExtFont() {
    const model = this.graph.getModel();
    const extFonts = model.extFonts;
    if (extFonts) {
      try {
        extFonts
          .split('|')
          .map((ef: string) => {
            const parts = ef.split('^');
            return { name: parts[0], url: parts[1] };
          })
          .forEach((f: { name: string; url: string }) => this.graph.addExtFont(f.name, f.url));
      } catch (e: any) {
        log.error('ExtFonts format error:', e && e.message);
      }
    }
  }

  applyGraph(): this {
    if (!this.graph) {
      return this;
    }
    if (this.mapMode) {
      // the map gives the positions: no zoom/fit/center, transparent background, no grid
      this.unzoomGraph();
      this.graph.view.scaleAndTranslate(1, 0, 0);
      this.tooltipGraph(this.tooltip);
      this.lockGraph(this.lock);
      this.container.style.backgroundImage = '';
      this.container.style.backgroundColor = '';
      this.graph.foldingEnabled = true;
      this.graph.cellRenderer.forceControlClickHandler = true;
      this.refresh();
      return this;
    }
    if (!this.scale) {
      this.zoomGraph(this.zoomPercent);
    } else {
      this.unzoomGraph();
    }
    this.tooltipGraph(this.tooltip);
    this.lockGraph(this.lock);
    if (this.scale && this.center) {
      this.fitGraph();
    } else {
      this.scaleGraph(this.scale);
      this.centerGraph(this.center);
    }
    this.gridGraph(this.grid);
    this.bgGraph(this.bgColor);
    this.graph.foldingEnabled = true;
    this.graph.cellRenderer.forceControlClickHandler = true;
    this.refresh();
    return this;
  }

  refresh(): this {
    if (this.graph) {
      this.graph.refresh();
    }
    return this;
  }

  destroyGraph(): this {
    try {
      this.stopEdit(true);
    } catch (e) {
      // ignore
    }
    this.destroyed = true;
    this.timers.destroy();
    this.listeners.forEach((remove) => remove());
    this.listeners = [];
    if (this.graph) {
      try {
        if (this.graph.tooltipHandler) {
          this.graph.tooltipHandler.hideTooltip();
        }
        this.graph.destroy();
      } catch (error) {
        log.warn('Error while destroying graph', error);
      }
    }
    this.graph = undefined;
    return this;
  }

  lockGraph(bool: boolean): this {
    this.graph.setEnabled(this.editing || !bool);
    this.lock = bool;
    return this;
  }

  /* ---------------- layout edition in the panel ---------------- */
  editing = false;
  private undoManager: any = null;
  private editedGeometry = new Set<string>();
  private editedValue = new Set<string>();
  private editRestore: Array<() => void> = [];

  /**
   * Allows moving/resizing shapes, moving edge points and editing labels in the panel.
   * Creating, deleting, connecting and styling stay in draw.io.
   * @param readOnlyLabels ids of the cells whose label must not be edited (labels with variables)
   */
  startEdit(readOnlyLabels: Set<string>) {
    const { mxUndoManager, mxEvent, mxGeometryChange, mxValueChange } = w();
    const g = this.graph;
    if (!g || this.editing) {
      return;
    }
    if (this.onMapping.active) {
      this.unsetMap();
    }
    this.editing = true;
    this.editedGeometry.clear();
    this.editedValue.clear();
    const restore = this.editRestore;
    const setFlag = (getter: string, setter: string, value: boolean) => {
      const previous = g[getter]();
      g[setter](value);
      restore.push(() => g[setter](previous));
    };
    setFlag('isCellsEditable', 'setCellsEditable', true);
    setFlag('isCellsMovable', 'setCellsMovable', true);
    setFlag('isCellsResizable', 'setCellsResizable', true);
    setFlag('isCellsBendable', 'setCellsBendable', true);
    setFlag('isConnectable', 'setConnectable', false);
    setFlag('isCellsDisconnectable', 'setCellsDisconnectable', false);
    setFlag('isDisconnectOnMove', 'setDisconnectOnMove', false);
    setFlag('isCellsCloneable', 'setCellsCloneable', false);
    setFlag('isCellsDeletable', 'setCellsDeletable', false);
    setFlag('isDropEnabled', 'setDropEnabled', false);
    setFlag('isSplitEnabled', 'setSplitEnabled', false);

    const self = this;
    const isCellEditable = g.isCellEditable;
    g.isCellEditable = function (cell: any) {
      return !readOnlyLabels.has(cell?.id) && isCellEditable.apply(this, arguments as any);
    };
    // labels of user objects (<UserObject label>) are handled by draw.io's Graph.cellLabelChanged
    restore.push(() => {
      g.isCellEditable = isCellEditable;
    });

    this.undoManager = new mxUndoManager();
    const onUndoable = (sender: any, evt: any) => this.undoManager.undoableEditHappened(evt.getProperty('edit'));
    const onChange = (sender: any, evt: any) => {
      const changes = evt.getProperty('changes') || evt.getProperty('edit')?.changes || [];
      changes.forEach((change: any) => {
        const id = change?.cell?.id;
        if (id === undefined || id === null) {
          return;
        }
        if (mxGeometryChange && change instanceof mxGeometryChange) {
          self.editedGeometry.add(id);
        } else if (mxValueChange && change instanceof mxValueChange) {
          self.editedValue.add(id);
        }
      });
      self.onEditChange?.();
    };
    const model = g.getModel();
    model.addListener(mxEvent.UNDO, onUndoable);
    g.getView().addListener(mxEvent.UNDO, onUndoable);
    model.addListener(mxEvent.CHANGE, onChange);
    restore.push(() => {
      model.removeListener(onUndoable);
      g.getView().removeListener(onUndoable);
      model.removeListener(onChange);
    });

    // Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) outside of the text editor and of the inputs of the page
    const onKey = (evt: KeyboardEvent) => {
      if (!(evt.ctrlKey || evt.metaKey) || g.isEditing()) {
        return;
      }
      const target = evt.target as HTMLElement | null;
      if (target && (target.closest('input, textarea, select, [contenteditable="true"]') || target.isContentEditable)) {
        return;
      }
      const key = evt.key.toLowerCase();
      if (key === 'z' && !evt.shiftKey) {
        this.undo();
      } else if (key === 'y' || (key === 'z' && evt.shiftKey)) {
        this.redo();
      } else {
        return;
      }
      evt.preventDefault();
      evt.stopPropagation();
    };
    document.addEventListener('keydown', onKey, true);
    restore.push(() => document.removeEventListener('keydown', onKey, true));

    this.container.classList.add('fc-layout-editing');
    restore.push(() => this.container.classList.remove('fc-layout-editing'));
    this.lockGraph(this.lock);
    this.tooltipGraph(this.tooltip);
  }

  /** callback when the edited model changes (undo/redo availability) */
  onEditChange: (() => void) | null = null;

  /** callback when the user clicks on a shape */
  onCellClick: ((cell: mxCell) => void) | null = null;

  /** Ends the edition. cancel: the label being edited is not applied */
  stopEdit(cancel: boolean) {
    if (!this.editing) {
      return;
    }
    const g = this.graph;
    if (g && g.isEditing()) {
      g.stopEditing(cancel);
    }
    if (g) {
      g.clearSelection();
    }
    this.editRestore.reverse().forEach((fn) => {
      try {
        fn();
      } catch (e) {
        // ignore
      }
    });
    this.editRestore = [];
    this.undoManager = null;
    this.editing = false;
    if (g) {
      this.lockGraph(this.lock);
      this.tooltipGraph(this.tooltip);
    }
  }

  /** Commits the label being edited (before reading the changes) */
  commitTextEdit() {
    if (this.graph && this.graph.isEditing()) {
      this.graph.stopEditing(false);
    }
  }

  /** Changes made since startEdit: geometry of the moved/resized cells, labels of the edited ones */
  getEdits(): Array<{ id: string; geometry?: string; value?: string }> {
    const { mxCodec, mxUtils } = w();
    const model = this.graph.getModel();
    const ids = new Set([...this.editedGeometry, ...this.editedValue]);
    const result: Array<{ id: string; geometry?: string; value?: string }> = [];
    ids.forEach((id) => {
      const cell = model.getCell(id);
      if (!cell) {
        return;
      }
      const edit: { id: string; geometry?: string; value?: string } = { id };
      if (this.editedGeometry.has(id) && cell.geometry) {
        edit.geometry = mxUtils.getXml(new mxCodec().encode(cell.geometry));
      }
      if (this.editedValue.has(id)) {
        const v = cell.value;
        edit.value = v && typeof v === 'object' && v.nodeType === 1 ? v.getAttribute('label') ?? '' : v === null || v === undefined ? '' : String(v);
      }
      result.push(edit);
    });
    return result;
  }

  canUndo(): boolean {
    return !!this.undoManager && this.undoManager.canUndo();
  }

  canRedo(): boolean {
    return !!this.undoManager && this.undoManager.canRedo();
  }

  undo() {
    if (this.canUndo()) {
      this.graph.stopEditing(false);
      this.undoManager.undo();
      this.onEditChange?.();
    }
  }

  redo() {
    if (this.canRedo()) {
      this.graph.stopEditing(false);
      this.undoManager.redo();
      this.onEditChange?.();
    }
  }

  tooltipGraph(bool: boolean): this {
    this.graph.setTooltips(!this.editing && !!bool);
    this.tooltip = bool;
    return this;
  }

  allowDrawio(bool: boolean): this {
    const { mxUrlConverter } = w();
    if (bool) {
      mxUrlConverter.prototype.baseUrl = 'https://app.diagrams.net/';
      mxUrlConverter.prototype.baseDomain = '';
    } else {
      mxUrlConverter.prototype.baseUrl = null;
      mxUrlConverter.prototype.baseDomain = null;
    }
    return this;
  }

  enableAnim(bool: boolean): this {
    this.animation = bool;
    return this;
  }

  centerGraph(bool: boolean): this {
    this.graph.centerZoom = false;
    this.graph.center(!!bool, !!bool);
    this.center = bool;
    return this;
  }

  scaleGraph(bool: boolean): this {
    if (bool) {
      this.unzoomGraph();
      this.graph.fit();
      this.graph.view.rendering = true;
    }
    this.scale = bool;
    return this;
  }

  fitGraph(): this {
    const margin = 2;
    const max = 3;
    const bounds = this.graph.getGraphBounds();
    const cw = this.graph.container.clientWidth - margin;
    const ch = this.graph.container.clientHeight - margin;
    const gw = bounds.width / this.graph.view.scale;
    const gh = bounds.height / this.graph.view.scale;
    if (gw <= 0 || gh <= 0 || cw <= 0 || ch <= 0) {
      return this;
    }
    const s = Math.min(max, Math.min(cw / gw, ch / gh));
    this.graph.view.scaleAndTranslate(
      s,
      (margin + cw - gw * s) / (2 * s) - bounds.x / this.graph.view.scale,
      (margin + ch - gh * s) / (2 * s) - bounds.y / this.graph.view.scale
    );
    this.cumulativeZoomFactor = this.graph.view.scale;
    return this;
  }

  gridGraph(bool: boolean): this {
    this.container.style.backgroundImage = bool
      ? "url('data:image/gif;base64,R0lGODlhCgAKAJEAAAAAAP///8zMzP///yH5BAEAAAMALAAAAAAKAAoAAAIJ1I6py+0Po2wFADs=')"
      : '';
    this.grid = bool;
    return this;
  }

  zoomGraph(percent: string): this {
    if (!this.scale && percent && percent.length > 0 && percent !== '100%' && percent !== '0%') {
      const ratio = Number(String(percent).replace('%', '')) / 100;
      if (isFinite(ratio) && ratio > 0) {
        this.graph.zoomTo(ratio, true);
        this.cumulativeZoomFactor = this.graph.view.scale;
      }
      this.zoomPercent = percent;
    } else {
      this.unzoomGraph();
    }
    this.zoom = true;
    return this;
  }

  unzoomGraph(): this {
    this.zoom = false;
    this.graph.zoomActual();
    this.cumulativeZoomFactor = 1;
    return this;
  }

  bgGraph(bgColor: string | null): this {
    this.bgColor = bgColor;
    this.container.style.backgroundColor = bgColor ? bgColor : '';
    return this;
  }

  getCurrentCells(prop: TPropertieKey): string[] {
    const result: string[] = [];
    const cells = this.graph.getModel().cells || {};
    Object.keys(cells).forEach((key) => {
      const mxcell = cells[key];
      if (prop === 'id') {
        result.push(this.getId(mxcell));
      } else if (prop === 'value') {
        result.push(this.getLabelCell(mxcell));
      }
    });
    return result;
  }

  /** Cells whose id/label matches the pattern (regex: honours the "Regular expression" switch of the mapping) */
  findMxCells(prop: TPropertieKey, pattern: string, regex = true): mxCell[] {
    const cells = this.getMxCells();
    const result: mxCell[] = [];
    Object.keys(cells).forEach((key) => {
      const mxcell = cells[key];
      const name = prop === 'id' ? mxcell.id : this.getLabelCell(mxcell);
      if (utils.matchString(name, pattern, regex)) {
        result.push(mxcell);
      }
    });
    return result;
  }

  selectMxCells(prop: TPropertieKey, pattern: string, regex = true) {
    this.findMxCells(prop, pattern, regex).forEach((c) => this.highlightCell(c));
  }

  unselectMxCells(prop: TPropertieKey, pattern: string, regex = true) {
    this.findMxCells(prop, pattern, regex).forEach((c) => this.unhighlightCell(c));
  }

  createOverlay(image: any, tooltip: string): any {
    const { mxCellOverlay, mxEvent } = w();
    const overlay = new mxCellOverlay(image, tooltip);
    overlay.addListener(mxEvent.CLICK, () => {
      // 0.9.0 used mxUtils.alert(); a non blocking tooltip is enough
      log.info(`${tooltip} - Last update: ${new Date()}`);
    });
    return overlay;
  }

  addOverlay(state: string, mxcell: mxCell) {
    this.graph.addCellOverlay(mxcell, this.createOverlay(this.graph.warningImage, `State: ${state}`));
    return this;
  }

  removeOverlay(mxcell: mxCell): this {
    this.graph.removeCellOverlays(mxcell);
    return this;
  }

  addLink(mxcell: mxCell, link: string): this {
    this.graph.setLinkForCell(mxcell, link);
    return this;
  }

  getLink(mxcell: mxCell): string | null {
    return this.graph.getLinkForCell(mxcell);
  }

  removeLink(mxcell: mxCell): this {
    this.graph.setLinkForCell(mxcell, null);
    return this;
  }

  getOrignalCells(prop: TPropertieKey): string[] {
    if (prop === 'id' || prop === 'value') {
      return this.cells[prop];
    }
    return [];
  }

  renameId(oldId: string, newId: string): this {
    const cells = this.getMxCells();
    const cell = cells[oldId];
    if (cell) {
      cell.id = newId;
    } else {
      log.warn(`Cell ${oldId} not found`);
    }
    return this;
  }

  getXmlModel(): string {
    const { mxCodec, mxUtils } = w();
    const encoder = new mxCodec();
    const node = encoder.encode(this.graph.getModel());
    return mxUtils.getXml(node);
  }

  getMxCells(): Record<string, mxCell> {
    return this.graph.getModel().cells || {};
  }

  getValuePropOfMxCell(prop: TPropertieKey, mxcell: mxCell): string | null {
    if (prop === 'id') {
      return this.getId(mxcell);
    }
    if (prop === 'value') {
      return this.getLabelCell(mxcell);
    }
    return null;
  }

  getStyleCell(mxcell: mxCell, style: string): any {
    const state = this.graph.view.getState(mxcell);
    if (state) {
      return state.style[style];
    }
    return null;
  }

  isAnimated() {
    return this.animation;
  }

  /**
   * Colors a cell, with a transition when the animations are enabled.
   * @param original the color comes from the diagram (restore): written as it is, whatever it is
   */
  setColorAnimCell(mxcell: mxCell, style: TStyleColorKeys, color: string | null, original = false): this {
    const id = `${style}_${mxcell.id}`;
    this.timers.clearTimeout(id);
    if (!color || !chroma.valid(color)) {
      // keywords of draw.io (none, default...), no color, or a color of the diagram that chroma does not know
      if (!color || original || isStyleColor(color)) {
        this.setStyleCell(mxcell, style, color);
      } else {
        warnInvalidColor(style, color);
      }
      return this;
    }
    const startColor = this.isAnimated() ? this.getStyleCell(mxcell, style) : null;
    if (!startColor || !chroma.valid(startColor)) {
      this.setStyleCell(mxcell, style, chroma(color).hex());
      return this;
    }
    const steps = chroma
      .scale([startColor, color])
      .mode('lrgb')
      .colors(CONSTANTS.CONF_COLORS_STEPS + 1);
    let count = 1;
    const graduate = () => {
      if (this.destroyed) {
        return;
      }
      if (count < steps.length) {
        this.setStyleCell(mxcell, style, steps[count]);
        count += 1;
        this.timers.setTimeout(graduate, CONSTANTS.CONF_COLORS_MS, id);
      }
    };
    graduate();
    return this;
  }

  setStyleCell(mxcell: mxCell, style: string, value: any): this {
    // A cell style is a `key=value;key=value` string: a text value containing `;` would add new keys
    // (e.g. `red;shape=image;image=http://…`). Values come from data/variables, so they are never written raw.
    if (typeof value === 'string' && value.includes(';')) {
      log.warn('Style value ignored because it contains ";"', style);
      return this;
    }
    if (this.graph) {
      this.graph.setCellStyles(style, value, [mxcell]);
    }
    return this;
  }

  setStyleAnimCell(mxcell: mxCell, style: string, endValue: any, beginValue?: any) {
    if (this.isAnimated() && endValue !== null && endValue !== undefined) {
      try {
        const end = Number(endValue);
        const begin = beginValue !== undefined ? Number(beginValue) : Number(this.getStyleCell(mxcell, style));
        if (!isFinite(end) || !isFinite(begin)) {
          this.setStyleCell(mxcell, style, endValue);
          return;
        }
        if (end !== begin) {
          const id = `${style}_${mxcell.id}`;
          this.timers.clearTimeout(id);
          const steps = utils.getIntervalCounter(begin, end, CONSTANTS.CONF_ANIMS_STEP);
          let count = 0;
          const graduate = () => {
            if (this.destroyed) {
              return;
            }
            if (count < steps.length) {
              this.setStyleCell(mxcell, style, steps[count].toString());
              count += 1;
              this.timers.setTimeout(graduate, CONSTANTS.CONF_ANIMS_MS, id);
            }
          };
          graduate();
        } else {
          this.setStyleCell(mxcell, style, endValue);
        }
      } catch (error) {
        this.setStyleCell(mxcell, style, endValue);
      }
    } else {
      this.setStyleCell(mxcell, style, endValue);
    }
  }

  /** CSS classes set by events (e.g. mxEdgeFlow) are re-applied each time mxGraph redraws the shape */
  setClassCell(mxcell: mxCell, className: string): this {
    if (!mxcell.GF_classes) {
      mxcell.GF_classes = new Set<string>();
    }
    mxcell.GF_classes.add(className);
    const state = this.graph.view.getState(mxcell);
    if (state) {
      this.applyClasses(state);
    }
    return this;
  }

  unsetClassCell(mxcell: mxCell, className: string): this {
    if (mxcell.GF_classes) {
      mxcell.GF_classes.delete(className);
    }
    const state = this.graph.view.getState(mxcell);
    if (state && state.shape && state.shape.node) {
      const { mxUtils, mxConstants } = w();
      if (className === 'mxEdgeFlowBoth') {
        this.removeFlowClone(state);
      }
      const paths = state.shape.node.getElementsByTagName('path');
      if (paths.length > 1) {
        const currentClass: string | null = paths[1].getAttribute('class');
        const classes = (currentClass ? currentClass.split(' ') : []).filter((c) => c && c !== className);
        if (classes.length > 0) {
          paths[1].setAttribute('class', classes.join(' '));
        } else {
          paths[1].removeAttribute('class');
        }
        if (mxUtils.getValue(state.style, mxConstants.STYLE_DASHED, '0') !== '1' && (!mxcell.GF_classes || mxcell.GF_classes.size === 0)) {
          paths[1].removeAttribute('stroke-dasharray');
        }
      }
    }
    return this;
  }

  private applyClasses(state: any) {
    const mxcell = state.cell;
    if (!state.shape || !state.shape.node) {
      return;
    }
    this.removeFlowClone(state);
    if (!mxcell || !mxcell.GF_classes || mxcell.GF_classes.size === 0) {
      return;
    }
    const { mxUtils, mxConstants } = w();
    const paths = state.shape.node.getElementsByTagName('path');
    if (paths.length > 1) {
      const line = paths[1];
      const currentClass: string | null = line.getAttribute('class');
      const classes: string[] = currentClass ? currentClass.split(' ').filter((c: string) => c) : [];
      mxcell.GF_classes.forEach((c: string) => {
        if (!classes.includes(c)) {
          classes.push(c);
        }
      });
      line.setAttribute('class', classes.join(' '));
      if (mxUtils.getValue(state.style, mxConstants.STYLE_DASHED, '0') !== '1') {
        line.setAttribute('stroke-dasharray', '8');
      }
      if (mxcell.GF_classes.has('mxEdgeFlowBoth')) {
        this.addFlowClone(state, line);
      }
    }
  }

  /**
   * Bidirectional flow: a copy of the line, animated in the other direction; both lines are
   * moved apart perpendicularly to the edge (from its first to its last point).
   */
  private addFlowClone(state: any, line: SVGPathElement) {
    const pts = state.absolutePoints;
    if (!pts || pts.length < 2 || !pts[0] || !pts[pts.length - 1]) {
      return;
    }
    const p0 = pts[0];
    const p1 = pts[pts.length - 1];
    const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    if (len === 0) {
      return;
    }
    const width = Number(line.getAttribute('stroke-width')) || 1;
    const d = Math.max(2, width) * 0.9 + 1;
    const nx = (-(p1.y - p0.y) / len) * d;
    const ny = ((p1.x - p0.x) / len) * d;
    const clone = line.cloneNode(true) as SVGPathElement;
    clone.setAttribute('data-fc-flow-clone', '1');
    const classes = (clone.getAttribute('class') || '')
      .split(' ')
      .filter((c) => c && c !== 'mxEdgeFlowBoth' && c !== 'mxEdgeFlow');
    classes.push('mxEdgeFlowReverse');
    clone.setAttribute('class', classes.join(' '));
    clone.setAttribute('transform', `translate(${-nx.toFixed(2)},${-ny.toFixed(2)})`);
    line.setAttribute('transform', `translate(${nx.toFixed(2)},${ny.toFixed(2)})`);
    line.setAttribute('data-fc-flow-moved', '1');
    line.parentNode?.insertBefore(clone, line.nextSibling);
  }

  private removeFlowClone(state: any) {
    const node: Element | undefined = state?.shape?.node;
    if (!node) {
      return;
    }
    node.querySelectorAll('[data-fc-flow-clone]').forEach((e) => e.remove());
    node.querySelectorAll('[data-fc-flow-moved]').forEach((e) => {
      e.removeAttribute('transform');
      e.removeAttribute('data-fc-flow-moved');
    });
  }

  getLabelCell(mxcell: mxCell): string {
    const { mxUtils } = w();
    if (mxUtils.isNode(mxcell.value)) {
      return mxcell.value.getAttribute('label');
    }
    return mxcell.getValue(mxcell);
  }

  setLabelCell(mxcell: mxCell, text: string): this {
    this.graph.cellLabelChanged(mxcell, text, false);
    return this;
  }

  getId(mxcell: mxCell): string {
    return mxcell.getId();
  }

  /** Mapping mode: next click on a cell returns its id/label */
  setMap(prop: TPropertieKey, callback: (value: string) => void, onCancel?: () => void) {
    this.onMapping = { active: true, prop, callback, onCancel: onCancel ?? null };
    this.container.style.cursor = 'crosshair';
    this.graph.click = this.eventClick.bind(this);
  }

  unsetMap() {
    this.onMapping = { active: false, prop: 'id', callback: null };
    this.container.style.cursor = 'auto';
    if (this.graph) {
      this.graph.click = this.clickBackup;
    }
  }

  eventClick(me: any) {
    if (this.onMapping.active) {
      const state = me.getState();
      if (state) {
        const value = this.getValuePropOfMxCell(this.onMapping.prop, state.cell);
        const cb = this.onMapping.callback;
        this.unsetMap();
        if (cb && value !== null && value !== undefined) {
          cb(value);
        }
      }
    }
  }

  eventDbClick(evt: MouseEvent, mxcell: mxCell) {
    if (this.mapMode && !this.editing) {
      return;
    }
    if (this.editing) {
      // double click edits the label (instead of zooming)
      if (mxcell && this.graph.isCellEditable(mxcell)) {
        this.graph.startEditingAtCell(mxcell, evt);
      }
      return;
    }
    if (mxcell !== undefined && mxcell !== null) {
      this.lazyZoomCell(mxcell);
    }
  }

  eventMouseWheel(evt: WheelEvent) {
    if (this.mapMode) {
      return;
    }
    if (!this.graph) {
      return;
    }
    const plain = this.plainWheelZoom || XGraph.isPanelEditorUrl();
    if (plain && evt.deltaY === 0) {
      return;
    }
    if (plain || this.graph.isZoomWheelEvent(evt)) {
      const rect = this.container.getBoundingClientRect();
      this.zoomStep(evt.deltaY < 0, evt.clientX - rect.left, evt.clientY - rect.top);
      evt.preventDefault();
      evt.stopPropagation();
    }
  }

  /** one zoom step (same factors as the wheel) around a point of the container (default: its center) */
  zoomStep(up: boolean, x?: number, y?: number): void {
    if (!this.graph || this.mapMode) {
      return;
    }
    if (x === undefined || y === undefined) {
      const rect = this.container.getBoundingClientRect();
      x = rect.width / 2;
      y = rect.height / 2;
    }
    this.cumulativeZoomFactor = this.cumulativeZoomFactor * (up ? 1.2 : 0.8);
    this.lazyZoomPointer(this.cumulativeZoomFactor, x, y);
    this.userZoomed = true;
  }

  /** restores the view changed by the user (wheel, pan, zoom buttons): same action as ESC */
  resetView(): void {
    if (!this.graph || !this.userZoomed) {
      return;
    }
    this.userZoomed = false;
    this.cumulativeZoomFactor = 1;
    this.graph.zoomActual();
    this.applyGraph();
  }

  /** the URL of Grafana shows the panel editor or the single panel view */
  static isPanelEditorUrl(): boolean {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.has('editPanel') || params.has('viewPanel');
    } catch (e) {
      return false;
    }
  }

  private eventSpaceKey(evt: KeyboardEvent, down: boolean) {
    if (evt.code !== 'Space' && evt.key !== ' ') {
      return;
    }
    if (!down) {
      this.endSpacePan();
      return;
    }
    if (this.spaceDown) {
      // auto-repeat while SPACE is held
      evt.preventDefault();
      return;
    }
    if (!this.graph || this.mapMode || this.destroyed || evt.ctrlKey || evt.altKey || evt.metaKey) {
      return;
    }
    const target = evt.target as HTMLElement | null;
    if (
      target &&
      (target.closest(
        'input, textarea, select, button, a[href], [contenteditable="true"], [role="button"], [role="checkbox"], [role="switch"], [role="radio"], [role="option"], [role="combobox"], [role="tab"], [role="menuitem"]'
      ) ||
        target.isContentEditable)
    ) {
      return;
    }
    if (this.graph.isEditing && this.graph.isEditing()) {
      return;
    }
    // only when the pointer is over the diagram
    if (!this.container.matches(':hover')) {
      return;
    }
    this.spaceDown = true;
    this.container.classList.add('fc-space-pan');
    evt.preventDefault();
  }

  private endSpacePan() {
    this.spaceDown = false;
    this.container.classList.remove('fc-space-pan');
    // a drag in course ends when the pointer is released
  }

  private panPointerDown(evt: PointerEvent) {
    if (!this.spaceDown || !this.graph || this.mapMode || this.pan || (evt.pointerType === 'mouse' && evt.button !== 0)) {
      return;
    }
    const t = this.graph.view.translate;
    this.pan = { pointerId: evt.pointerId, x: evt.clientX, y: evt.clientY, tx: t.x, ty: t.y };
    try {
      this.container.setPointerCapture(evt.pointerId);
    } catch (e) {
      // ignore
    }
    this.container.classList.add('fc-panning');
    if (this.graph.tooltipHandler) {
      this.graph.tooltipHandler.hideTooltip();
    }
    evt.preventDefault();
    evt.stopImmediatePropagation();
  }

  private panPointerMove(evt: PointerEvent) {
    const pan = this.pan;
    if (!pan || pan.pointerId !== evt.pointerId || !this.graph) {
      return;
    }
    const scale = this.graph.view.scale || 1;
    this.graph.view.scaleAndTranslate(
      scale,
      pan.tx + (evt.clientX - pan.x) / scale,
      pan.ty + (evt.clientY - pan.y) / scale
    );
    this.userZoomed = true;
    evt.preventDefault();
    evt.stopImmediatePropagation();
  }

  private panPointerEnd(evt: PointerEvent) {
    const pan = this.pan;
    if (!pan || pan.pointerId !== evt.pointerId) {
      return;
    }
    this.pan = null;
    this.container.classList.remove('fc-panning');
    try {
      this.container.releasePointerCapture(evt.pointerId);
    } catch (e) {
      // ignore
    }
    this.panJustEnded = true;
    window.setTimeout(() => {
      this.panJustEnded = false;
    }, 0);
    evt.stopImmediatePropagation();
  }

  /** while SPACE is held or a pan is active, the diagram does not receive clicks or selections */
  private blockWhilePanning(evt: Event) {
    if (this.spaceDown || this.pan || this.panJustEnded) {
      evt.preventDefault();
      evt.stopImmediatePropagation();
    }
  }

  eventKey(evt: KeyboardEvent) {
    if (evt.key !== 'Escape' || !this.graph) {
      return;
    }
    if (this.onMapping.active) {
      const onCancel = this.onMapping.onCancel;
      this.unsetMap();
      if (onCancel) {
        onCancel();
      }
    }
    if (!evt.defaultPrevented) {
      this.resetView();
    }
  }

  lazyZoomPointer(factor: number, offsetX: number, offsetY: number) {
    let dx = offsetX * 2;
    let dy = offsetY * 2;
    factor = this.cumulativeZoomFactor / this.graph.view.scale;
    const scale = Math.max(0.01, Math.min(160, Math.round(this.graph.view.scale * factor * 100) / 100));
    factor = scale / this.graph.view.scale;
    if (factor > 1) {
      const f = (factor - 1) / (scale * 2);
      dx *= -f;
      dy *= -f;
    } else {
      const f = (1 / factor - 1) / (this.graph.view.scale * 2);
      dx *= f;
      dy *= f;
    }
    this.graph.view.scaleAndTranslate(scale, this.graph.view.translate.x + dx, this.graph.view.translate.y + dy);
    this.cumulativeZoomFactor = scale;
  }

  highlightCells(cells?: mxCell[]) {
    const list = cells ?? Object.values(this.getMxCells());
    list.forEach((c) => this.highlightCell(c));
  }

  unhighlightCells(cells?: mxCell[]) {
    const list = cells ?? Object.values(this.getMxCells());
    list.forEach((c) => this.unhighlightCell(c));
  }

  highlightCell(cell: mxCell) {
    if (!this.graph || !cell || cell.highlight) {
      return;
    }
    const { mxUtils, mxConstants, mxCellHighlight } = w();
    const state = this.graph.view.getState(cell);
    if (state != null) {
      const sw = Math.max(5, Number(mxUtils.getValue(state.style, mxConstants.STYLE_STROKEWIDTH, 1)) + 4);
      const hl = new mxCellHighlight(this.graph, '#99ff33', sw, false);
      hl.opacity = 100;
      hl.highlight(state);
      cell.highlight = hl;
    }
  }

  unhighlightCell(mxcell: mxCell) {
    if (mxcell && mxcell.highlight) {
      const { mxUtils } = w();
      const hl = mxcell.highlight;
      if (hl.shape != null) {
        mxUtils.setPrefixedStyle(hl.shape.node.style, 'transition', 'all 500ms ease-in-out');
        hl.shape.node.style.opacity = 0;
      }
      this.timers.setTimeout(() => hl.destroy(), 500, `unhighlight_${mxcell.id}_${utils.uniqueID()}`);
      mxcell.highlight = null;
    }
  }

  blinkCell(mxcell: mxCell, ms: number) {
    if (!(ms > 0)) {
      return;
    }
    if (mxcell.blink && mxcell.blink_ms === ms) {
      return;
    }
    this.unblinkCell(mxcell);
    mxcell.blink = true;
    mxcell.blink_ms = ms;
    const id = `blink_${mxcell.id}`;
    const { mxUtils, mxConstants, mxCellHighlight } = w();
    const blOn = () => {
      if (this.destroyed || !mxcell.blink || !this.graph) {
        return;
      }
      const state = this.graph.view.getState(mxcell);
      if (state != null) {
        const sw = Math.max(5, Number(mxUtils.getValue(state.style, mxConstants.STYLE_STROKEWIDTH, 1)) + 4);
        const hl = new mxCellHighlight(this.graph, CONSTANTS.CONF_BLINK_COLOR, sw, false);
        hl.opacity = 100;
        hl.highlight(state);
        mxcell.blink_on = hl;
      }
      this.timers.setTimeout(blOff, ms, id);
    };
    const blOff = () => {
      if (mxcell.blink_on) {
        mxcell.blink_on.destroy();
        mxcell.blink_on = null;
      }
      if (this.destroyed || !mxcell.blink) {
        return;
      }
      this.timers.setTimeout(blOn, ms, id);
    };
    blOn();
  }

  unblinkCell(mxcell: mxCell) {
    const id = `blink_${mxcell.id}`;
    this.timers.clearTimeout(id);
    if (mxcell.blink_on) {
      try {
        mxcell.blink_on.destroy();
      } catch (e) {
        // ignore
      }
      mxcell.blink_on = null;
    }
    mxcell.blink = null;
    mxcell.blink_ms = 0;
  }

  getBlinkMxCell(mxcell: mxCell): number {
    return !!mxcell.blink ? mxcell.blink_ms : 0;
  }

  isCollapsedCell(mxcell: mxCell): boolean {
    return this.graph.isCellCollapsed(mxcell);
  }

  collapseCell(mxcell: mxCell) {
    if (!this.isCollapsedCell(mxcell)) {
      this.graph.foldCells(true, false, [mxcell], null, null);
    }
  }

  expandCell(mxcell: mxCell) {
    if (this.isCollapsedCell(mxcell)) {
      this.graph.foldCells(false, false, [mxcell], null, null);
    }
  }

  hideCell(mxcell: mxCell) {
    if (this.isVisibleCell(mxcell)) {
      this.graph.model.setVisible(mxcell, false);
    }
  }

  showCell(mxcell: mxCell) {
    if (!this.isVisibleCell(mxcell)) {
      this.graph.model.setVisible(mxcell, true);
    }
  }

  isVisibleCell(mxcell: mxCell): boolean {
    return this.graph.model.isVisible(mxcell);
  }

  private animateGeometry(mxcell: mxCell, x: number, y: number, width: number, height: number) {
    const { mxRectangle } = w();
    const geo = this.graph.model.getGeometry(mxcell);
    if (!geo) {
      return;
    }
    const id = `resize_${mxcell.id}`;
    this.timers.clearTimeout(id);
    if (this.isAnimated()) {
      const sx = utils.getIntervalCounter(geo.x, x, CONSTANTS.CONF_ANIMS_STEP);
      const sy = utils.getIntervalCounter(geo.y, y, CONSTANTS.CONF_ANIMS_STEP);
      const sw = utils.getIntervalCounter(geo.width, width, CONSTANTS.CONF_ANIMS_STEP);
      const sh = utils.getIntervalCounter(geo.height, height, CONSTANTS.CONF_ANIMS_STEP);
      let count = 0;
      const graduate = () => {
        if (this.destroyed) {
          return;
        }
        if (count < sx.length) {
          this.graph.resizeCell(mxcell, new mxRectangle(sx[count], sy[count], sw[count], sh[count]), true);
          count += 1;
          this.timers.setTimeout(graduate, CONSTANTS.CONF_ANIMS_MS, id);
        }
      };
      graduate();
    } else {
      this.graph.resizeCell(mxcell, new mxRectangle(x, y, width, height), true);
    }
  }

  resizeCell(mxcell: mxCell, percent: number, origine: MxGeometry) {
    if (!isFinite(percent)) {
      return;
    }
    const w0 = origine.width;
    const h0 = origine.height;
    const nw = w0 * (percent / 100);
    const nh = h0 * (percent / 100);
    const nx = origine.x - (nw - w0) / 2;
    const ny = origine.y - (nh - h0) / 2;
    this.animateGeometry(mxcell, nx, ny, nw, nh);
  }

  changeSizeCell(mxcell: mxCell, width: number | undefined, height: number | undefined, origine: MxGeometry) {
    if (width !== undefined && !isFinite(width)) {
      width = undefined;
    }
    if (height !== undefined && !isFinite(height)) {
      height = undefined;
    }
    let x = origine.x;
    let y = origine.y;
    // negative values grow the shape to the left/top (0.9.0 behaviour)
    x = width !== undefined && width < 0 ? x + width + origine.width : x;
    y = height !== undefined && height < 0 ? y + height + origine.height : y;
    const nh = height !== undefined ? Math.abs(height) : origine.height;
    const nw = width !== undefined ? Math.abs(width) : origine.width;
    this.animateGeometry(mxcell, x, y, nw, nh);
  }

  getSizeCell(mxcell: mxCell): MxGeometry | undefined {
    const g = this.graph.model.getGeometry(mxcell);
    return g ? g : undefined;
  }

  resetSizeCell(mxcell: mxCell, mxgeo: MxGeometry) {
    const { mxRectangle } = w();
    this.timers.clearTimeout(`resize_${mxcell.id}`);
    this.graph.resizeCell(mxcell, new mxRectangle(mxgeo.x, mxgeo.y, mxgeo.width, mxgeo.height), true);
  }

  lazyZoomCell(mxcell: mxCell) {
    const { mxRectangle } = w();
    if (mxcell && mxcell.isVertex && mxcell.isVertex()) {
      const state = this.graph.view.getState(mxcell);
      if (state !== null && state !== undefined) {
        this.graph.zoomToRect(new mxRectangle(state.x, state.y, state.width, state.height));
        this.cumulativeZoomFactor = this.graph.view.scale;
        this.userZoomed = true;
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Default colors (light / dark)                                       */
/* ------------------------------------------------------------------ */

export interface GraphPalette {
  dark: boolean;
  /** background behind the diagram (edge label background in dark mode) */
  background: string;
}

const LIGHT = { font: '#000000', stroke: '#000000', fill: '#FFFFFF' };
const DARK = { font: '#FFFFFF', stroke: '#FFFFFF' };

/**
 * The viewer of 0.9.0 (draw.io 13) only knows the light stylesheet: text and lines black, edge
 * labels on a white background. Recent draw.io renders the elements without explicit color with
 * the colors of its theme; in dark mode: text and lines white, edge labels on the page background.
 */
export function applyPaletteToStylesheet(graph: any, palette: GraphPalette | null) {
  if (!palette || !palette.dark || !graph || !graph.getStylesheet) {
    return;
  }
  const sheet = graph.getStylesheet();
  const vertex = sheet.getDefaultVertexStyle();
  const edge = sheet.getDefaultEdgeStyle();
  vertex.fontColor = DARK.font;
  vertex.strokeColor = DARK.stroke;
  vertex.fillColor = palette.background;
  edge.fontColor = DARK.font;
  edge.strokeColor = DARK.stroke;
  edge.labelBackgroundColor = palette.background;
}

const COLOR_KEYS = ['fontColor', 'strokeColor', 'fillColor', 'labelBackgroundColor', 'labelBorderColor', 'gradientColor', 'swimlaneFillColor'];

/** Color of a style value written by recent draw.io: "default" and "light-dark(a, b)" */
export function resolveAdaptiveColor(key: string, value: string, palette: GraphPalette | null): string | null {
  const dark = !!(palette && palette.dark);
  const v = value.trim();
  const m = /^light-dark\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)$/i.exec(v);
  if (m) {
    return dark ? m[2] : m[1];
  }
  if (v.toLowerCase() !== 'default') {
    return null;
  }
  const background = palette ? palette.background : LIGHT.fill;
  switch (key) {
    case 'fontColor':
      return dark ? DARK.font : LIGHT.font;
    case 'strokeColor':
    case 'labelBorderColor':
      return dark ? DARK.stroke : LIGHT.stroke;
    case 'fillColor':
    case 'labelBackgroundColor':
    case 'swimlaneFillColor':
    case 'gradientColor':
      return dark ? background : LIGHT.fill;
    default:
      return null;
  }
}

export function resolveStyleColors(style: string, palette: GraphPalette | null): string {
  if (!style || !/default|light-dark/i.test(style)) {
    return style;
  }
  return style
    .split(';')
    .map((entry) => {
      const i = entry.indexOf('=');
      if (i < 0) {
        return entry;
      }
      const key = entry.slice(0, i);
      if (!COLOR_KEYS.includes(key)) {
        return entry;
      }
      const resolved = resolveAdaptiveColor(key, entry.slice(i + 1), palette);
      return resolved === null ? entry : `${key}=${resolved}`;
    })
    .join(';');
}

/** Rewrites the adaptive colors of the cells (before the states record the original styles) */
export function resolveAdaptiveColors(model: any, palette: GraphPalette | null) {
  const cells = (model && model.cells) || {};
  Object.keys(cells).forEach((id) => {
    const cell = cells[id];
    if (cell && typeof cell.style === 'string') {
      const style = resolveStyleColors(cell.style, palette);
      if (style !== cell.style) {
        cell.style = style;
      }
    }
  });
}
