import type { mxCell, TPropertieKey, TStyleColorKeys, TStyleEventKeys } from '../types';
import { isStyleColor, warnInvalidColor } from './colors';
import { CONSTANTS, GFVariables, log, ReplaceVariablesFn } from './globals';
import type XGraph from './graph';
import type { Metric } from './metrics';
import { EventMap, Rule } from './rules';
import { TooltipHandler } from './tooltip';
import { isFinite } from 'lodash';

/** event actions that change a color (applied through the color state of the cell) */
export const COLOR_EVENT_KEYS = new Set<string>(['fillColor', 'strokeColor', 'fontColor']);

/* ------------------------------------------------------------------ */
/* Sub states                                                          */
/* ------------------------------------------------------------------ */
export class GFState {
  keys: string[] = [];
  matchedKey: Map<string, boolean> = new Map();
  changedKey: Map<string, boolean> = new Map();
  originalValue: Map<string, any> = new Map();
  matchValue: Map<string, any> = new Map();
  matchLevel: Map<string, number> = new Map();
  static DEFAULTLEVEL = -1;

  constructor(
    public xgraph: XGraph,
    public mxcell: mxCell
  ) {}

  addValue(key: string, value: any) {
    if (!this.hasKey(key)) {
      this.keys.push(key);
    }
    this.originalValue.set(key, value);
    this.matchValue.set(key, value);
    this.matchLevel.set(key, GFState.DEFAULTLEVEL);
    this.matchedKey.set(key, false);
    this.changedKey.set(key, false);
  }

  hasKey(key: string): boolean {
    return this.keys.includes(key);
  }

  getOriginalValue(key: string): any {
    if (!this.hasKey(key)) {
      this.originalValue.set(key, this.default_core(key));
    }
    return this.originalValue.get(key);
  }

  getMatchValue(key: string): any {
    if (!this.hasKey(key)) {
      this.matchValue.set(key, this.getOriginalValue(key));
    }
    return this.matchValue.get(key);
  }

  set(key: string, value: any, level: number): boolean {
    const matchLevel = this.matchLevel.get(key);
    if (matchLevel === undefined) {
      this.addValue(key, this.default_core(key));
      return this.set(key, value, level);
    }
    if (matchLevel <= level) {
      this.matchLevel.set(key, level);
      this.matchedKey.set(key, true);
      this.matchValue.set(key, value);
      return true;
    }
    return false;
  }

  apply(key?: string): this {
    if (key !== undefined) {
      if (this.isMatched(key)) {
        const value = this.getMatchValue(key);
        try {
          this.apply_core(key, value);
        } catch (error) {
          log.error('Error on apply for key ' + key, error);
        }
        this.changedKey.set(key, true);
        this.matchedKey.set(key, false);
      } else if (this.isChanged(key)) {
        this.reset(key);
      }
    } else {
      [...this.keys].forEach((k) => this.apply(k));
    }
    return this;
  }

  default_core(key: any): any {
    return null;
  }

  apply_core(key: any, value: any) {}

  reset_core(key: any, value: any) {}

  isMatched(key?: string): boolean {
    if (key !== undefined) {
      return this.matchedKey.get(key) === true;
    }
    return this.keys.some((k) => this.isMatched(k));
  }

  isChanged(key?: string): boolean {
    if (key !== undefined) {
      return this.changedKey.get(key) === true;
    }
    return this.keys.some((k) => this.isChanged(k));
  }

  getLevel(key?: string): number {
    if (key !== undefined) {
      const level = this.matchLevel.get(key);
      return level !== undefined ? level : GFState.DEFAULTLEVEL;
    }
    let level = GFState.DEFAULTLEVEL;
    this.keys.forEach((k) => (level = Math.max(level, this.getLevel(k))));
    return level;
  }

  unset(key?: string): this {
    if (key !== undefined) {
      this.matchValue.set(key, this.originalValue.get(key));
      this.matchedKey.set(key, false);
      this.matchLevel.set(key, -1);
    } else {
      this.keys.forEach((k) => this.unset(k));
    }
    return this;
  }

  reset(key?: string): this {
    if (key !== undefined) {
      this.unset(key);
      const value = this.getOriginalValue(key);
      try {
        this.reset_core(key, value);
      } catch (error) {
        log.error('Error on reset for key ' + key, error);
      }
      this.changedKey.set(key, false);
      this.matchedKey.set(key, false);
    } else {
      [...this.keys].forEach((k) => this.reset(k));
    }
    return this;
  }

  prepare(): this {
    if (this.isChanged()) {
      this.unset();
    }
    return this;
  }
}

class EventState extends GFState {
  geo: { x: number; y: number; width: number; height: number } | undefined = undefined;

  constructor(xgraph: XGraph, mxcell: mxCell) {
    super(xgraph, mxcell);
    const geo = this.xgraph.getSizeCell(this.mxcell);
    // copy: the geometry object of the model is replaced when the cell is resized
    this.geo = geo ? { x: geo.x, y: geo.y, width: geo.width, height: geo.height } : undefined;
  }

  default_core(key: TStyleEventKeys): any {
    return this._get(key);
  }

  /** width and height must be resized in one operation, otherwise one cancels the other */
  apply(key?: string): this {
    if (key !== undefined) {
      return super.apply(key);
    }
    const sizeKeys = ['width', 'height'].filter((k) => this.hasKey(k));
    if (sizeKeys.length > 0 && this.geo !== undefined) {
      const wM = this.isMatched('width');
      const hM = this.isMatched('height');
      if (wM || hM) {
        try {
          this.xgraph.changeSizeCell(
            this.mxcell,
            wM ? Number(this.getMatchValue('width')) : undefined,
            hM ? Number(this.getMatchValue('height')) : undefined,
            this.geo
          );
        } catch (error) {
          log.error('Error on resize', error);
        }
      } else if (this.isChanged('width') || this.isChanged('height')) {
        this.xgraph.resetSizeCell(this.mxcell, this.geo);
      }
      sizeKeys.forEach((k) => {
        if (this.isMatched(k)) {
          this.changedKey.set(k, true);
          this.matchedKey.set(k, false);
        } else if (this.isChanged(k)) {
          this.unset(k);
          this.changedKey.set(k, false);
        }
      });
    }
    this.keys.filter((k) => !sizeKeys.includes(k)).forEach((k) => super.apply(k));
    return this;
  }

  apply_core(key: TStyleEventKeys, value: any) {
    this._set(key, value === undefined ? null : value);
  }

  reset_core(key: TStyleEventKeys, value: any) {
    this._set(key, value === undefined ? null : value);
  }

  _set(key: TStyleEventKeys, value: any) {
    if (value === undefined) {
      value = null;
    }
    let beginValue: any = undefined;
    const toUnset = this.isChanged(key) && !this.isMatched(key);
    let className = '';
    let newkey: string = key;
    if (key.startsWith('class_')) {
      newkey = 'class';
      className = key.substring(6);
    }
    switch (newkey) {
      case 'class':
        if (toUnset) {
          this.xgraph.unsetClassCell(this.mxcell, className);
        } else {
          this.xgraph.setClassCell(this.mxcell, className);
        }
        break;
      case 'text':
        this.xgraph.setLabelCell(this.mxcell, String(value));
        break;
      case 'visibility':
        value = String(value);
        if (value === '0') {
          this.xgraph.hideCell(this.mxcell);
        } else if (value === '1') {
          this.xgraph.showCell(this.mxcell);
        }
        break;
      case 'fold':
        value = String(value);
        if (value === '0') {
          this.xgraph.collapseCell(this.mxcell);
        } else if (value === '1') {
          this.xgraph.expandCell(this.mxcell);
        }
        break;
      case 'height':
      case 'width':
        // width/height are applied together in apply(); here only the reset path arrives
        if (this.geo !== undefined && !this.isMatched('width') && !this.isMatched('height')) {
          this.xgraph.resetSizeCell(this.mxcell, this.geo);
        }
        break;
      case 'size':
        if (this.geo !== undefined) {
          this.xgraph.resizeCell(this.mxcell, Number(value), this.geo);
        }
        break;
      case 'barPos':
      case 'fontSize':
      case 'opacity':
      case 'textOpacity':
      case 'rotation':
        beginValue = this._get(key);
        beginValue = beginValue === undefined || beginValue === null ? EventMap.getDefaultValue(key) : beginValue;
        this.xgraph.setStyleAnimCell(this.mxcell, key, value, beginValue);
        break;
      case 'blink':
        if (!!value && Number(value) > 0) {
          this.xgraph.blinkCell(this.mxcell, Number(value));
        } else {
          this.xgraph.unblinkCell(this.mxcell);
        }
        break;
      default:
        this.xgraph.setStyleCell(this.mxcell, key, value);
        break;
    }
  }

  _get(key: TStyleEventKeys): any {
    switch (key) {
      case 'text':
        return this.xgraph.getLabelCell(this.mxcell);
      case 'visibility':
        return this.xgraph.isVisibleCell(this.mxcell) === false ? '0' : '1';
      case 'height':
        return this.geo !== undefined ? this.geo.height : undefined;
      case 'width':
        return this.geo !== undefined ? this.geo.width : undefined;
      case 'size':
        return 100;
      case 'fold':
        return this.xgraph.isCollapsedCell(this.mxcell) === true ? '0' : '1';
      case 'blink':
        return this.xgraph.getBlinkMxCell(this.mxcell);
      default:
        return this.xgraph.getStyleCell(this.mxcell, key);
    }
  }
}

class TextState extends GFState {
  default_core(key: any): string | null {
    return this.xgraph.getLabelCell(this.mxcell);
  }
  apply_core(key: string, value: any) {
    this.xgraph.setLabelCell(this.mxcell, value);
  }
  reset_core(key: string, value: any) {
    this.xgraph.setLabelCell(this.mxcell, value);
  }
}

class LinkState extends GFState {
  default_core(key: any): string | null {
    return this.xgraph.getLink(this.mxcell);
  }
  apply_core(key: string, value: any) {
    this.xgraph.addLink(this.mxcell, value);
  }
  reset_core(key: string, value: any) {
    if (value === undefined || value === null || value.length === 0) {
      this.xgraph.removeLink(this.mxcell);
    } else {
      this.xgraph.addLink(this.mxcell, value);
    }
  }
}

class ShapeState extends GFState {
  default_core(key: any): string | null {
    return this.xgraph.getStyleCell(this.mxcell, key);
  }
  apply_core(key: TStyleColorKeys, value: any) {
    this.xgraph.setColorAnimCell(this.mxcell, key, value === undefined ? null : value);
  }
  reset_core(key: TStyleColorKeys, value: any) {
    this.xgraph.setColorAnimCell(this.mxcell, key, value === undefined ? null : value, true);
  }
}

class TooltipState extends GFState {
  tooltipHandler: TooltipHandler | undefined;

  constructor(xgraph: XGraph, mxcell: mxCell) {
    super(xgraph, mxcell);
    this.addValue('tooltip', false);
    this.mxcell.GF_tooltipHandler = null;
  }

  setTooltip(rule: Rule, metric: Metric, color: string, value: string, level = -1) {
    let tpColor: string | null = null;
    let label: string = rule.data.tooltipLabel;
    if (!this.tooltipHandler) {
      this.tooltipHandler = new TooltipHandler(this.mxcell);
    }
    if (label === null || label === undefined || label.length === 0) {
      if (rule.data.metricType === 'serie') {
        label = metric.getName();
      }
      if (rule.data.metricType === 'table') {
        label = rule.data.column;
      }
    }
    if (rule.data.tooltipColors) {
      tpColor = color;
    }
    const serieName = rule.data.metricType === 'serie' ? metric.getName() : rule.data.column;
    const metricTooltip = this.tooltipHandler
      .addMetric()
      .setLabel(label)
      .setSerie(serieName)
      .setHost(rule.data.metricType === 'serie' ? String((metric as any).labels?.host ?? (metric as any).labels?.hostname ?? (metric as any).labels?.host_name ?? '') : '')
      .setValue(value)
      .setColor(tpColor)
      .setDirection(rule.data.tpDirection);
    if (level >= 0) {
      metricTooltip.setLevel(level, rule.data.colors.length, color);
    }
    if (rule.data.type === 'number') {
      try {
        const avg = metric.getStat('avg', rule.data.column);
        const max = metric.getStat('max', rule.data.column);
        if (isFinite(avg) && isFinite(max)) {
          metricTooltip.setStats(rule.getFormattedValue(avg), rule.getFormattedValue(max));
        }
      } catch (error) {
        // without statistics
      }
    }
    if (rule.data.tpGraph) {
      const logScale = rule.data.tpGraphScale === 'log';
      const lines = rule.getThresholdLines().map((th) => {
        return {
          plot: logScale ? (th.value > 0 ? Math.log10(th.value) : NaN) : th.value,
          color: th.color,
          label: rule.getFormattedValue(th.value),
        };
      });
      metricTooltip
        .addGraph(rule.data.tpGraphType)
        .setThresholds(lines)
        .setTimeFormat((ms, span) => rule.formatTime(ms, span < 3600000 ? 'HH:mm:ss' : span < 86400000 ? 'HH:mm' : 'DD/MM HH:mm'))
        .setColor(tpColor)
        .setColumn(rule.data.column)
        .setMetric(metric)
        .setSize(rule.data.tpGraphSize)
        .setScaling(rule.data.tpGraphLow, rule.data.tpGraphHigh)
        .setScale(rule.data.tpGraphScale);
    }
    this.tooltipHandler.updateDate();
  }

  apply(key?: string): this {
    if (key !== undefined && key === 'tooltip') {
      if (this.isMatched(key) && this.getMatchValue(key) === true) {
        if (this.tooltipHandler != null && this.tooltipHandler.isChecked()) {
          this.mxcell.GF_tooltipHandler = this.tooltipHandler;
        }
        super.apply(key);
      }
    } else {
      this.keys.forEach((k) => this.apply(k));
    }
    return this;
  }

  prepare(): this {
    super.prepare();
    this.reset();
    return this;
  }

  reset(key?: string): this {
    if (key !== undefined && key === 'tooltip') {
      this.mxcell.GF_tooltipHandler = null;
      if (this.tooltipHandler) {
        this.tooltipHandler.destroy();
      }
      this.tooltipHandler = undefined;
      super.reset(key);
    } else {
      this.keys.forEach((k) => this.reset(k));
    }
    return this;
  }
}

class IconState extends GFState {
  default_core(key: string): any {
    return false;
  }
  apply_core(key: string, value: any) {
    if (key === 'icon') {
      if (value === true) {
        if (!this.isChanged(key)) {
          this.xgraph.addOverlay('WARNING/ERROR', this.mxcell);
        }
      } else if (this.isChanged(key)) {
        this.xgraph.removeOverlay(this.mxcell);
      }
    }
  }
  reset_core(key: string) {
    if (key === 'icon') {
      this.xgraph.removeOverlay(this.mxcell);
    }
  }
}

/* ------------------------------------------------------------------ */
/* State of one cell                                                   */
/* ------------------------------------------------------------------ */
export class State {
  mxcell: mxCell;
  cellId: string;
  newcellId: string | undefined;
  previousId: string | undefined;
  edited: boolean | undefined;
  xgraph: XGraph;
  changed = false;
  matched = false;
  shapeState: ShapeState;
  tooltipState: TooltipState;
  iconState: IconState;
  eventState: EventState;
  textState: TextState;
  linkState: LinkState;
  variables: GFVariables;
  status: Map<string, any> = new Map();
  globalLevel = -1;
  originalText: string;

  constructor(mxcell: mxCell, xgraph: XGraph, replaceFn?: ReplaceVariablesFn) {
    this.mxcell = mxcell;
    this.cellId = mxcell.id;
    this.xgraph = xgraph;
    this.shapeState = new ShapeState(xgraph, mxcell);
    this.tooltipState = new TooltipState(xgraph, mxcell);
    this.iconState = new IconState(xgraph, mxcell);
    this.eventState = new EventState(xgraph, mxcell);
    this.textState = new TextState(xgraph, mxcell);
    this.linkState = new LinkState(xgraph, mxcell);
    this.variables = new GFVariables(replaceFn);
    this.originalText = this.xgraph.getLabelCell(mxcell);
  }

  setState(rule: Rule, metric: Metric): this {
    if (!rule.isHidden() && rule.matchMetric(metric)) {
      const beginPerf = performance.now();
      const value = rule.getValueForMetric(metric);
      const formattedValue = rule.getFormattedValue(value);
      const level = rule.getThresholdLevel(value);
      const color =
        rule.data.gradient && rule.data.type === 'number' ? rule.getColorForValue(value) : rule.getColorForLevel(level);
      this.variables.set(CONSTANTS.VAR_STR_RULENAME, rule.data.alias);
      this.variables.set(CONSTANTS.VAR_NUM_VALUE, value);
      this.variables.set(CONSTANTS.VAR_STR_FORMATED, formattedValue);
      this.variables.set(CONSTANTS.VAR_NUM_LEVEL, level);
      this.variables.set(CONSTANTS.VAR_STR_COLOR, color);

      // SHAPE
      let cellProp = this.getCellProp(rule.data.shapeProp);
      rule.getShapeMaps().forEach((shape) => {
        const k = shape.data.style;
        if (!shape.isHidden() && rule.usesMapping(shape) && shape.match(cellProp, rule.data.shapeRegEx)) {
          this.matched = true;
          this.globalLevel = level > this.globalLevel ? level : this.globalLevel;
          if (shape.toColorize(level)) {
            if (this.shapeState.set(k, color, level)) {
              this.status.set(k, color);
            }
          }
          if (rule.toTooltipize(level)) {
            if (this.tooltipState.set('tooltip', true, level)) {
              this.status.set('tooltip', true);
            }
            this.tooltipState.setTooltip(rule, metric, color, formattedValue, level);
          }
          if (rule.toIconize(level)) {
            if (this.iconState.set('icon', true, level)) {
              this.status.set('icon', true);
            }
          }
        }
      });

      // TEXT
      cellProp = this.getCellProp(rule.data.textProp);
      rule.getTextMaps().forEach((text) => {
        const k = 'label';
        if (!text.isHidden() && rule.usesMapping(text) && text.match(cellProp, rule.data.textRegEx) && text.toLabelize(level)) {
          this.matched = true;
          this.globalLevel = level > this.globalLevel ? level : this.globalLevel;
          const textScoped = this.variables.replaceText(formattedValue);
          const v = text.getReplaceText(this.textState.getMatchValue(k), textScoped);
          if (this.textState.set(k, v, level)) {
            this.status.set(k, v);
          }
        }
      });

      // EVENTS
      cellProp = this.getCellProp(rule.data.eventProp);
      rule.getEventMaps().forEach((event) => {
        const k = event.data.style;
        if (!event.isHidden() && rule.usesMapping(event) && event.match(cellProp, rule.data.eventRegEx) && event.toEventable(level)) {
          this.matched = true;
          this.globalLevel = level > this.globalLevel ? level : this.globalLevel;
          const v = this.variables.eval(event.data.value);
          if (COLOR_EVENT_KEYS.has(k) && !isStyleColor(v)) {
            // not applied: the shape keeps (or gets back) its original color
            warnInvalidColor(k, v);
          } else if (COLOR_EVENT_KEYS.has(k)) {
            // color events share the state of the color mappings: one original color restored, the highest level wins
            if (this.shapeState.set(k, v, level)) {
              this.status.set(k, v);
            }
          } else if (this.eventState.set(k, v, level)) {
            this.status.set(k, v);
          }
        }
      });

      // LINK
      cellProp = this.getCellProp(rule.data.linkProp);
      rule.getLinkMaps().forEach((link) => {
        const k = 'link';
        if (!link.isHidden() && rule.usesMapping(link) && link.match(cellProp, rule.data.linkRegEx) && link.toLinkable(level)) {
          this.matched = true;
          this.globalLevel = level > this.globalLevel ? level : this.globalLevel;
          const v = this.variables.replaceText(link.getLink());
          if (this.linkState.set(k, v, level)) {
            this.status.set(k, v);
          }
        }
      });

      if (level >= rule.highestLevel && this.matched) {
        rule.highestLevel = level;
        rule.highestValue = value;
        rule.highestFormattedValue = formattedValue;
        rule.highestColor = color;
      }
      rule.execTimes += performance.now() - beginPerf;
    }
    return this;
  }

  unsetState(): this {
    this.eventState.unset();
    this.textState.unset();
    this.linkState.unset();
    this.tooltipState.unset();
    this.iconState.unset();
    this.matched = false;
    return this;
  }

  /** Restores the original look of the cell (colors, texts, links, icons, sizes...) */
  resetState(): this {
    [this.shapeState, this.tooltipState, this.iconState, this.textState, this.eventState, this.linkState].forEach((s) => {
      try {
        s.reset();
      } catch (error) {
        log.error('resetState', error);
      }
    });
    this.variables.clear();
    this.status.clear();
    this.globalLevel = -1;
    this.matched = false;
    this.changed = false;
    return this;
  }

  getCellProp(prop: TPropertieKey): string | null {
    if (prop === 'id') {
      return this.cellId;
    }
    if (prop === 'value') {
      return this.originalText;
    }
    return null;
  }

  getLevel(): number {
    return this.globalLevel;
  }

  getTextLevel(): string {
    return this.globalLevel === -1 ? '' : this.globalLevel.toString();
  }

  getStatus(key: string): any {
    let style = this.status.get(key);
    if (style !== undefined && style !== null) {
      return style;
    }
    style = this.xgraph.getStyleCell(this.mxcell, key);
    if (style === null || style === undefined) {
      style = '';
    }
    this.status.set(key, style);
    return style;
  }

  applyState(): this {
    if (this.matched || this.changed) {
      this.changed = true;
      this.shapeState.apply();
      this.tooltipState.apply();
      this.iconState.apply();
      this.textState.apply();
      this.eventState.apply();
      this.linkState.apply();
    }
    return this;
  }

  prepare(): this {
    if (this.changed) {
      this.shapeState.prepare();
      this.tooltipState.prepare();
      this.iconState.prepare();
      this.textState.prepare();
      this.eventState.prepare();
      this.linkState.prepare();
      this.variables.clear();
      this.status.clear();
      this.globalLevel = -1;
      this.matched = false;
    }
    return this;
  }

  highlightCell(): this {
    this.xgraph.highlightCell(this.mxcell);
    return this;
  }

  unhighlightCell(): this {
    this.xgraph.unhighlightCell(this.mxcell);
    return this;
  }
}

/* ------------------------------------------------------------------ */
/* StateHandler                                                        */
/* ------------------------------------------------------------------ */
export class StateHandler {
  states: Map<string, State> = new Map();
  edited = false;

  constructor(
    public xgraph: XGraph,
    private replaceFn?: ReplaceVariablesFn
  ) {
    this.initStates();
  }

  initStates(): this {
    this.states.clear();
    const mxcells = this.xgraph.getMxCells();
    Object.keys(mxcells || {}).forEach((key) => {
      const mxcell = mxcells[key];
      this.states.set(mxcell.id, new State(mxcell, this.xgraph, this.replaceFn));
    });
    return this;
  }

  getStatesForRule(rule: Rule): Map<string, State> {
    const result = new Map<string, State>();
    const xgraph = this.xgraph;
    this.states.forEach((state) => {
      const mxcell = state.mxcell;
      const id: string = mxcell.id;
      let name = xgraph.getValuePropOfMxCell(rule.data.shapeProp, mxcell);
      if (name !== null && rule.matchShape(name)) {
        result.set(id, state);
        return;
      }
      name = xgraph.getValuePropOfMxCell(rule.data.textProp, mxcell);
      if (rule.matchText(name)) {
        result.set(id, state);
        return;
      }
      name = xgraph.getValuePropOfMxCell(rule.data.linkProp, mxcell);
      if (rule.matchLink(name)) {
        result.set(id, state);
        return;
      }
      name = xgraph.getValuePropOfMxCell(rule.data.eventProp, mxcell);
      if (rule.matchEvent(name)) {
        result.set(id, state);
      }
    });
    return result;
  }

  getStates(): Map<string, State> {
    return this.states;
  }

  getStatesForInspect(): State[] {
    return Array.from(this.states.values());
  }

  getState(cellId: string): State | undefined {
    return this.states.get(cellId);
  }

  countStates(): number {
    return this.states.size;
  }

  prepare(): this {
    this.states.forEach((state) => state.prepare());
    return this;
  }

  setStates(rules: Rule[], metrics: Metric[]): this {
    this.prepare();
    rules.forEach((rule) => {
      // the metrics of a rule share its cells; each one is evaluated like a rule of its own,
      // in order (as several rules on the same shapes: the highest level wins)
      const group = rule.getMetricRules();
      group.forEach((r) => {
        r.highestLevel = -1;
        r.highestFormattedValue = '';
        r.highestColor = '';
        r.highestValue = '';
        r.execTimes = 0;
      });
      if (rule.states === undefined || rule.states.size === 0) {
        rule.states = this.getStatesForRule(rule);
      }
      group.forEach((r) => {
        r.states = rule.states;
      });
      rule.states.forEach((state) => {
        group.forEach((r) => {
          metrics.forEach((metric) => {
            state.setState(r, metric);
          });
        });
      });
    });
    return this;
  }

  applyStates(): this {
    this.states.forEach((state) => {
      try {
        state.applyState();
      } catch (error) {
        log.error('Error applying state of cell', state.cellId, error);
      }
    });
    return this;
  }
}
