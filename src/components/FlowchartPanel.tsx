import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { css, injectGlobal } from '@emotion/css';
import {
  CoreApp,
  DataHoverClearEvent,
  DataHoverEvent,
  GrafanaTheme2,
  LegacyGraphHoverClearEvent,
  LegacyGraphHoverEvent,
  PanelProps,
  BusEventWithPayload,
} from '@grafana/data';
import { DashboardCursorSync } from '@grafana/schema';
import { Alert, Button, IconButton, Spinner, usePanelContext, useStyles2, useTheme2 } from '@grafana/ui';
import { getAppEvents } from '@grafana/runtime';
import type { FlowchartingOptions, TFlowchartData } from '../types';
import { FlowchartingController } from '../core/controller';
import { loadDrawio } from '../core/drawio';
import { applyCellEdits, downloadSource, getStoredSource, normalizeFlowchartData, normalizeFlowchartHandlerData } from '../core/flowchart';
import { normalizeRulesHandlerData } from '../core/rules';
import { extractLocations, type GeoPoint } from '../core/geo';
import { GeoMap } from '../core/geomap';
import { t, useLang } from '../i18n';

// Map background: the graph lets the events go to the map, except on the shapes
let mapCssInjected = false;
function injectMapCss() {
  if (mapCssInjected) {
    return;
  }
  mapCssInjected = true;
  injectGlobal(`
    .fc-map-mode { pointer-events: none; }
    .fc-map-mode svg { pointer-events: none; }
    .fc-map-mode svg g { pointer-events: visiblePainted; }
    .fc-map-mode.fc-layout-editing, .fc-map-mode.fc-layout-editing svg { pointer-events: auto; }
  `);
}

let panCssInjected = false;
/** cursor of the pan with SPACE + drag (class set by XGraph) */
function injectPanCss() {
  if (panCssInjected) {
    return;
  }
  panCssInjected = true;
  injectGlobal(`
    .fc-space-pan, .fc-space-pan * { cursor: grab !important; }
    .fc-space-pan.fc-panning, .fc-space-pan.fc-panning * { cursor: grabbing !important; }
  `);
}

export interface FlowchartingInstanceState {
  controller?: FlowchartingController;
}

type Props = PanelProps<FlowchartingOptions>;

/** Same type as VariablesChanged of Grafana (public/app/features/variables/types.ts) */
class VariablesChangedEvent extends BusEventWithPayload<{ refreshAll?: boolean; panelIds?: number[] }> {
  static type = 'variables-changed';
}

const injectedThemes = new Set<string>();
function injectTooltipTheme(theme: GrafanaTheme2) {
  const key = theme.isDark ? 'dark' : 'light';
  if (injectedThemes.has(key)) {
    return;
  }
  injectedThemes.add(key);
  const scope = theme.isDark ? 'body:not(.theme-light)' : 'body.theme-light';
  injectGlobal(`
    ${scope} div.fc-graph-tooltip {
      background: ${theme.colors.background.secondary};
      color: ${theme.colors.text.primary};
      border: 1px solid ${theme.colors.border.medium};
      box-shadow: ${theme.shadows.z2};
      font-family: ${theme.typography.fontFamily};
    }
    ${scope} div.fc-graph-tooltip .tooltip-muted {
      color: ${theme.colors.text.secondary};
    }
    ${scope} div.fc-graph-tooltip .fc-threshold-label {
      stroke: ${theme.colors.background.secondary};
    }
    ${scope} div.fc-graph-tooltip .ct-label {
      color: ${theme.colors.text.secondary};
      fill: ${theme.colors.text.secondary};
    }
  `);
}

const getStyles = (theme: GrafanaTheme2) => ({
  wrapper: css({
    position: 'relative',
    overflow: 'hidden',
    '&:hover .fc-view-toolbar, &:focus-within .fc-view-toolbar': { opacity: 1 },
  }),
  viewToolbar: css({
    position: 'absolute',
    top: theme.spacing(0.5),
    right: theme.spacing(0.5),
    zIndex: 9,
    display: 'flex',
    gap: theme.spacing(0.25),
    padding: theme.spacing(0.25),
    background: theme.colors.background.primary,
    border: `1px solid ${theme.colors.border.weak}`,
    borderRadius: theme.shape.radius.default,
    boxShadow: theme.shadows.z1,
    opacity: 0,
    transition: 'opacity 0.15s ease-in-out',
  }),
  map: css({
    position: 'absolute',
    inset: 0,
    '.ol-attribution': { fontSize: 11 },
  }),
  bgImage: css({
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    backgroundPosition: 'center',
  }),
  chart: css({
    position: 'absolute',
    inset: 0,
    margin: 0,
    touchAction: 'none',
    border: 'none',
    cursor: 'default',
  }),
  notice: css({
    position: 'absolute',
    top: theme.spacing(1),
    left: theme.spacing(1),
    right: theme.spacing(1),
    zIndex: 11,
    padding: theme.spacing(0.5, 1),
    background: theme.colors.warning.transparent,
    border: `1px solid ${theme.colors.warning.border}`,
    borderRadius: theme.shape.radius.default,
    color: theme.colors.text.primary,
    fontSize: theme.typography.bodySmall.fontSize,
    // information only: the map and the shapes under it keep receiving the mouse
    pointerEvents: 'none',
  }),
  editBanner: css({
    position: 'absolute',
    bottom: theme.spacing(1),
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 10,
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    padding: theme.spacing(0.5, 1),
    background: theme.colors.background.primary,
    border: `1px solid ${theme.colors.primary.border}`,
    borderRadius: theme.shape.radius.default,
    boxShadow: theme.shadows.z2,
    whiteSpace: 'nowrap',
  }),
  overlay: css({
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
    '& > *': { pointerEvents: 'auto' },
  }),
  mapping: css({
    position: 'absolute',
    top: theme.spacing(1),
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 10,
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    padding: theme.spacing(0.5, 1),
    background: theme.colors.background.primary,
    border: `1px solid ${theme.colors.warning.border}`,
    borderRadius: theme.shape.radius.default,
    boxShadow: theme.shadows.z2,
  }),
  error: css({
    position: 'absolute',
    left: theme.spacing(1),
    right: theme.spacing(1),
    bottom: theme.spacing(1),
    zIndex: 5,
  }),
});

/** Stable key of a value (to trigger effects only when the content changes) */
const EMPTY_POINTS: GeoPoint[] = [];

function useStableKey(value: any): string {
  return useMemo(() => JSON.stringify(value), [value]);
}

export const FlowchartPanel: React.FC<Props> = (props) => {
  const { options, data, width, height, replaceVariables, timeZone, eventBus, onOptionsChange } = props;
  useLang();
  const theme = useTheme2();
  const styles = useStyles2(getStyles);
  const panelContext = usePanelContext();
  const onInstanceStateChange = panelContext.onInstanceStateChange;
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<FlowchartingController | undefined>(undefined);
  const [controller, setController] = useState<FlowchartingController | undefined>(undefined);
  const [libError, setLibError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [, forceRender] = useReducer((x: number) => x + 1, 0);

  injectTooltipTheme(theme);
  injectPanCss();

  // Normalised options (also protects against partially saved/invalid JSON)
  const flowchart: TFlowchartData = useMemo(
    () => normalizeFlowchartData(options?.flowchartsData?.flowcharts?.[0]),
    [options?.flowchartsData]
  );
  const rulesData = useMemo(() => normalizeRulesHandlerData(options?.rulesData), [options?.rulesData]);

  /* ---------- creation / destruction ---------- */
  useEffect(() => {
    let cancelled = false;
    loadDrawio()
      .then(() => {
        if (cancelled || !containerRef.current) {
          return;
        }
        const c = new FlowchartingController(containerRef.current);
        controllerRef.current = c;
        setController(c);
      })
      .catch((error) => {
        console.error('FlowCharting: unable to load draw.io libraries', error);
        if (!cancelled) {
          setLibError(t('Unable to load draw.io libraries: {error}', { error: error && error.message ? error.message : String(error) }));
        }
      });
    return () => {
      cancelled = true;
      if (controllerRef.current) {
        controllerRef.current.destroy();
        controllerRef.current = undefined;
      }
    };
  }, []);

  // Share the controller with the option editors
  useEffect(() => {
    if (controller && onInstanceStateChange) {
      onInstanceStateChange({ controller } as FlowchartingInstanceState);
    }
  }, [controller, onInstanceStateChange]);

  // Re-render the panel (mapping banner) when the controller changes
  useEffect(() => {
    if (!controller) {
      return;
    }
    return controller.subscribe(() => forceRender());
  }, [controller]);

  /* ---------- context ---------- */
  if (controller) {
    controller.setReplaceVariables((text: string) => replaceVariables(text, undefined, 'text'));
    controller.setTimeZone(timeZone);
    // in the panel editor the wheel zooms without Ctrl (the page does not scroll there)
    controller.setPlainWheelZoom(panelContext.app === CoreApp.PanelEditor);
    // lets the editors replace rules and diagram in one options update (import of a 0.9.0 panel)
    controller.setOptionsReplacer((next) => onOptionsChange(next));
  }

  /* ---------- rules ---------- */
  const rulesKey = useStableKey(rulesData);
  // dashboard variables used in the rules (links, texts...) are resolved when the states are computed
  const rulesWithVarsKey = replaceVariables(rulesKey, undefined, 'text');
  useEffect(() => {
    if (controller) {
      controller.setRules(rulesData);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, rulesKey, rulesWithVarsKey]);

  /* ---------- data ---------- */
  useEffect(() => {
    if (controller) {
      controller.setData(data.series);
    }
  }, [controller, data.series]);

  /* ---------- source ---------- */
  // Recomputed at each render (replaceVariables keeps the same identity when variables change;
  // the panel re-renders on VariablesChanged, see below). For "download", the file is fetched
  // once per URL and the variables it contains are replaced at each render, like 0.9.0 which
  // reloaded the source on 'template-variable-value-updated'.
  const replacedUrl = flowchart.download ? replaceVariables(flowchart.url, undefined, 'text') : '';
  const [downloaded, setDownloaded] = useState<{ url: string; text: string } | null>(null);
  // 0.9.0 downloaded the source again when a dashboard variable changed
  const [variablesVersion, bumpVariables] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (!controller || !flowchart.download) {
      return;
    }
    const abort = new AbortController();
    downloadSource(replacedUrl, abort.signal)
      .then((text) => {
        if (!abort.signal.aborted) {
          setDownloadError(null);
          setDownloaded({ url: replacedUrl, text });
        }
      })
      .catch((error) => {
        if (!abort.signal.aborted) {
          setDownloadError(t('Unable to download {url}: {error}', { url: replacedUrl, error: error && error.message ? error.message : String(error) }));
        }
      });
    return () => abort.abort();
  }, [controller, flowchart.download, replacedUrl, variablesVersion]);

  let content: string | null;
  if (flowchart.download) {
    content = downloaded && downloaded.url === replacedUrl ? replaceVariables(downloaded.text, undefined, 'text') : null;
  } else {
    content = replaceVariables(getStoredSource(flowchart) || '', undefined, 'text');
  }
  const displayRef = useRef(flowchart);
  useEffect(() => {
    displayRef.current = flowchart;
  }, [flowchart]);

  // colors of the elements without explicit color (see GraphPalette)
  const paletteDark = flowchart.colors === 'dark' || (flowchart.colors === 'auto' && theme.isDark);
  const paletteBackground = paletteDark
    ? flowchart.bgColor || (props.transparent ? theme.colors.background.canvas : theme.components.panel.background)
    : '';
  useEffect(() => {
    if (!controller || content === null) {
      return;
    }
    const palette = flowchart.colors === 'light' ? null : { dark: paletteDark, background: paletteBackground };
    controller.loadSource({ type: flowchart.type, content }, displayRef.current, palette);
  }, [controller, flowchart.type, content, flowchart.colors, paletteDark, paletteBackground]);

  // Dashboard variables used only in the diagram (not in the options) do not re-render the panel
  // in Grafana 13: listen to the event published by the dashboard when a variable changes.
  useEffect(() => {
    const sub = getAppEvents().subscribe(VariablesChangedEvent, () => bumpVariables());
    return () => sub.unsubscribe();
  }, []);

  /* ---------- display options ---------- */
  const displayKey = useStableKey([
    flowchart.scale,
    flowchart.center,
    flowchart.grid,
    flowchart.zoom,
    flowchart.bgColor,
    flowchart.lock,
    flowchart.tooltip,
    flowchart.allowDrawio,
    flowchart.enableAnim,
  ]);
  const firstDisplay = useRef(true);
  useEffect(() => {
    if (!controller) {
      return;
    }
    if (firstDisplay.current) {
      firstDisplay.current = false;
      return;
    }
    controller.setDisplay(flowchart);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, displayKey]);

  /* ---------- map background ---------- */
  const mapOptions = flowchart.map;
  const mapEnabled = mapOptions.enabled;
  const mapRef = useRef<HTMLDivElement>(null);
  const [geomap, setGeomap] = useState<GeoMap | null>(null);
  useEffect(() => {
    if (!mapEnabled || !mapRef.current) {
      return;
    }
    injectMapCss();
    const m = new GeoMap(
      mapRef.current,
      () => controllerRef.current?.positionMapCells(),
      () => {
        controllerRef.current?.setMapError(m.error);
        forceRender();
      }
    );
    setGeomap(m);
    return () => {
      m.destroy();
      setGeomap(null);
    };
  }, [mapEnabled]);
  useEffect(() => {
    if (geomap) {
      geomap.setProvider(mapOptions);
    }
  }, [geomap, mapOptions]);
  const locations = useMemo(
    () => (mapEnabled ? extractLocations(data.series, mapOptions) : null),
    [mapEnabled, data.series, mapOptions]
  );
  const locationsKey = useStableKey(locations ? locations.points : null);
  const offsetsKey = useStableKey(mapOptions.offsets);
  // coordinates found in the properties of the shapes (they also work without host locations)
  const [shapePointsState, setShapePoints] = useState<GeoPoint[]>([]);
  const shapePoints = mapEnabled ? shapePointsState : EMPTY_POINTS;
  const shapePointsKey = useStableKey(shapePoints);
  const mapError = (geomap && geomap.error) || (shapePoints.length === 0 && locations && locations.error) || null;
  useEffect(() => {
    if (!controller) {
      return;
    }
    if (!geomap || !locations) {
      controller.setMapBinding(null);
      return;
    }
    controller.setMapBinding({
      matchBy: mapOptions.matchBy,
      property: mapOptions.mapProperty,
      latProperty: mapOptions.latProperty,
      lonProperty: mapOptions.lonProperty,
      onShapePoints: (points) => setShapePoints(points),
      locations: locations.byName,
      project: (lat, lon) => geomap.project(lat, lon),
      getView: () => geomap.getView(),
      offsets: mapOptions.offsets,
    });
    geomap.render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, geomap, locationsKey, mapOptions.matchBy, mapOptions.mapProperty, mapOptions.latProperty, mapOptions.lonProperty, offsetsKey]);
  useEffect(() => {
    controller?.setMapError(mapError);
  }, [controller, mapError]);
  // initial view: fit the hosts (again when the list of hosts changes) or the configured view
  useEffect(() => {
    if (!geomap || !locations) {
      return;
    }
    if (mapOptions.fit) {
      geomap.fit([...locations.points, ...shapePoints]);
    } else {
      geomap.setView(mapOptions.centerLat, mapOptions.centerLon, mapOptions.zoom);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geomap, locationsKey, shapePointsKey, mapOptions.fit, mapOptions.centerLat, mapOptions.centerLon, mapOptions.zoom]);
  useEffect(() => {
    containerRef.current?.classList.toggle('fc-map-mode', mapEnabled);
  }, [mapEnabled, controller]);
  // the map is frozen while the diagram is edited (the offsets of the moved shapes are relative to it)
  const editingNow = !!controller && controller.isEditing();
  useEffect(() => {
    geomap?.setInteractive(!editingNow);
  }, [geomap, editingNow]);
  useEffect(() => {
    const el = containerRef.current;
    if (!geomap || !el) {
      return;
    }
    // the wheel over a shape zooms the map too
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (controllerRef.current?.isEditing()) {
        return;
      }
      geomap.zoomAt(e.deltaY, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [geomap]);

  /* ---------- size ---------- */
  // while editing, the map keeps its size (the shapes do not follow it): resized at the end of the edition
  const editingForSize = !!controller && controller.isEditing();
  useEffect(() => {
    if (!editingForSize) {
      geomap?.updateSize();
    }
    if (controller) {
      controller.applyOptions();
    }
  }, [controller, geomap, width, height, editingForSize]);

  /* ---------- shared crosshair (graph-hover of 0.9.0) ---------- */
  const syncRef = useRef(panelContext.sync);
  useEffect(() => {
    syncRef.current = panelContext.sync;
  }, [panelContext.sync]);
  useEffect(() => {
    if (!controller || !eventBus) {
      return;
    }
    let timer: number | undefined;
    const isSyncEnabled = () => {
      const sync = syncRef.current ? syncRef.current() : DashboardCursorSync.Off;
      return sync !== DashboardCursorSync.Off;
    };
    const schedule = (ts: number | undefined) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => controller.setHover(ts), 50);
    };
    const subs = [
      eventBus.getStream(DataHoverEvent).subscribe((evt) => {
        const time = evt.payload?.point?.time;
        if (isSyncEnabled() && typeof time === 'number') {
          schedule(time);
        }
      }),
      eventBus.getStream(LegacyGraphHoverEvent).subscribe((evt) => {
        const time = (evt.payload as any)?.pos?.x;
        if (isSyncEnabled() && typeof time === 'number') {
          schedule(time);
        }
      }),
      eventBus.getStream(DataHoverClearEvent).subscribe(() => schedule(undefined)),
      eventBus.getStream(LegacyGraphHoverClearEvent).subscribe(() => schedule(undefined)),
    ];
    return () => {
      window.clearTimeout(timer);
      subs.forEach((s) => s.unsubscribe());
    };
  }, [controller, eventBus]);

  const [editError, setEditError] = useState<string | null>(null);
  const saveLayout = () => {
    if (!controller) {
      return;
    }
    const edits = controller.finishLayoutEdit(true);
    const offsets = controller.takeMapOffsets();
    if (edits.length === 0 && !offsets) {
      return;
    }
    try {
      const { source, missing } = edits.length > 0 ? applyCellEdits(flowchart.xml, edits) : { source: flowchart.xml, missing: [] };
      const current = normalizeFlowchartHandlerData(options.flowchartsData);
      const flowcharts = [...current.flowcharts];
      const base = flowcharts[0] ?? flowchart;
      flowcharts[0] = { ...base, xml: source, map: offsets ? { ...base.map, offsets } : base.map };
      onOptionsChange({ ...options, flowchartsData: { flowcharts } });
      setEditError(missing.length > 0 ? t('Not saved (cells not found in the definition): {cells}', { cells: missing.join(', ') }) : null);
    } catch (e: any) {
      setEditError(t('Unable to save the changes: {error}', { error: e && e.message ? e.message : String(e) }));
    }
  };

  const error =
    libError ||
    (flowchart.download ? downloadError : null) ||
    controller?.sourceError ||
    editError ||
    (mapEnabled ? mapError : null) ||
    null;

  // background image (behind the graph, so the opacity does not affect the shapes)
  let bgImageStyle: React.CSSProperties | null = null;
  if (flowchart.bgImage) {
    const raw = flowchart.bgImage.startsWith('data:') ? flowchart.bgImage : replaceVariables(flowchart.bgImage, undefined, 'text');
    const fit = flowchart.bgImageFit;
    bgImageStyle = {
      backgroundImage: `url("${raw.replace(/"/g, '%22')}")`,
      backgroundRepeat: fit === 'tile' ? 'repeat' : 'no-repeat',
      backgroundSize: fit === 'fill' ? '100% 100%' : fit === 'tile' ? 'auto' : fit,
      opacity: flowchart.bgImageOpacity / 100,
    };
  }
  return (
    <div className={styles.wrapper} style={{ width, height }} data-testid="flowcharting-panel">
      {mapEnabled && <div ref={mapRef} className={styles.map} data-testid="flowcharting-map" />}
      {bgImageStyle && !mapEnabled && <div className={styles.bgImage} style={bgImageStyle} data-testid="flowcharting-bg-image" />}
      <div ref={containerRef} className={styles.chart} style={{ width, height }} data-testid="flowcharting-chart" />
      {!controller && !libError && (
        <div className={styles.overlay}>
          <Spinner />
        </div>
      )}
      {controller && controller.isMapping() && (
        <div className={styles.mapping} data-testid="flowcharting-mapping-banner">
          <span>{t('Select object to map')}</span>
          <Button size="sm" variant="destructive" icon="times" onClick={() => controller.cancelMapping()}>
            {t('Cancel')}
          </Button>
        </div>
      )}
      {controller && controller.isEditing() && (
        <div className={styles.editBanner} data-testid="flowcharting-edit-banner">
          <span title={t('Drag to move, handles to resize, double-click to edit the text (click outside to finish it). Rules are paused while editing.')}>
            {t('Editing diagram')}
          </span>
          <Button size="sm" variant="secondary" icon="history-alt" tooltip={t('Undo (Ctrl+Z)')} aria-label="Undo" disabled={!controller.canUndo()} onClick={() => controller.undo()} />
          <Button size="sm" variant="secondary" icon="repeat" tooltip={t('Redo (Ctrl+Y)')} aria-label="Redo" disabled={!controller.canRedo()} onClick={() => controller.redo()} />
          <Button size="sm" variant="secondary" onClick={() => controller.finishLayoutEdit(false)}>
            {t('Discard')}
          </Button>
          <Button size="sm" variant="primary" icon="save" onClick={saveLayout}>
            {t('Save')}
          </Button>
        </div>
      )}
      {controller && controller.canShowViewToolbar() && !mapEnabled && (
        <div className={`${styles.viewToolbar} fc-view-toolbar`} data-testid="fc-view-toolbar">
          <IconButton name="search-plus" size="md" aria-label="Zoom in" title={t('Zoom in')} data-testid="fc-view-zoom-in" onClick={() => controller.zoomViewIn()} />
          <IconButton name="search-minus" size="md" aria-label="Zoom out" title={t('Zoom out')} data-testid="fc-view-zoom-out" onClick={() => controller.zoomViewOut()} />
          <IconButton name="expand-arrows-alt" size="md" aria-label="Reset view" title={t('Reset view (Esc)')} data-testid="fc-view-reset" onClick={() => controller.resetView()} />
        </div>
      )}
      {controller?.editNotice && (
        <div className={styles.notice} data-testid="flowcharting-edit-notice">
          {controller.editNotice}
        </div>
      )}
      {error && (
        <div className={styles.error}>
          <Alert title="FlowCharting React" severity="error">
            {error}
          </Alert>
        </div>
      )}
    </div>
  );
};
