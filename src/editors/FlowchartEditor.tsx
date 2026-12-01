import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StandardEditorProps } from '@grafana/data';
import { Button, ColorPickerInput, InlineSwitch, Input, TextArea, useStyles2 } from '@grafana/ui';
import type { FlowchartingOptions, TFlowchartData, TFlowchartHandlerData, TMapOptions, TSourceTypeKeys } from '../types';
import { CONSTANTS } from '../core/globals';
import { downloadSource, flowchartUtils, normalizeFlowchartData, normalizeFlowchartHandlerData } from '../core/flowchart';
import XGraph from '../core/graph';
import { isDrawioLoaded } from '../core/drawio';
import { getCommonStyles, LanguagePicker, Picker, Row, SectionTitle, SuggestInput, useController } from './common';
import { t, useLang } from '../i18n';
import { getFrameFieldNames, parseLocationsText } from '../core/geo';
import { parseImportedPanel } from '../migration';

type Props = StandardEditorProps<TFlowchartHandlerData, any, FlowchartingOptions>;

/** Opens the diagram in draw.io (embed mode, JSON protocol) and returns the saved xml */
export function openDrawioEditor(
  editorUrl: string,
  theme: string,
  xml: string,
  onSave: (xml: string) => void,
  onClose?: () => void
): () => void {
  let base = (editorUrl || 'https://embed.diagrams.net').trim();
  if (!/^https?:\/\//i.test(base)) {
    base = 'https://' + base;
  }
  const sep = base.includes('?') ? '&' : '?';
  const url = `${base}${sep}embed=1&proto=json&spin=1&libraries=1&saveAndExit=1&noSaveBtn=1&ui=${encodeURIComponent(
    theme || 'dark'
  )}&src=grafana`;
  const editorWindow = window.open(url, 'flowcharting-drawio-editor', 'width=1280,height=720');
  let origin: string | null = null;
  let closed = false;
  const cleanup = () => {
    if (closed) {
      return;
    }
    closed = true;
    window.removeEventListener('message', listener);
    window.clearInterval(watcher);
    if (onClose) {
      onClose();
    }
  };
  const listener = (event: MessageEvent) => {
    if (!editorWindow || event.source !== editorWindow) {
      return;
    }
    // after init, only the editor page that announced itself may save (not a page the popup navigated to)
    if (origin !== null && event.origin !== origin) {
      return;
    }
    let msg: any;
    try {
      msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
    } catch (e) {
      return;
    }
    if (!msg || typeof msg !== 'object') {
      return;
    }
    if (msg.event === 'init') {
      origin = event.origin;
      editorWindow.postMessage(JSON.stringify({ action: 'load', xml, autosave: 0 }), origin);
    } else if (msg.event === 'save' && typeof msg.xml === 'string') {
      onSave(msg.xml);
      if (msg.exit) {
        editorWindow.close();
        cleanup();
      }
    } else if (msg.event === 'exit') {
      editorWindow.close();
      cleanup();
    }
  };
  window.addEventListener('message', listener);
  const watcher = window.setInterval(() => {
    if (!editorWindow || editorWindow.closed) {
      cleanup();
    }
  }, 1000);
  if (!editorWindow) {
    cleanup();
  }
  return () => {
    if (editorWindow && !editorWindow.closed) {
      editorWindow.close();
    }
    cleanup();
  };
}

export const FlowchartEditor: React.FC<Props> = ({ value, onChange, context }) => {
  useLang();
  const styles = useStyles2(getCommonStyles);
  const controller = useController(context);
  const handlerData = useMemo(() => normalizeFlowchartHandlerData(value), [value]);
  const fc: TFlowchartData = handlerData.flowcharts[0] ?? normalizeFlowchartData({});
  const source = fc.type === 'csv' ? fc.csv : fc.xml;
  const [localSource, setLocalSource] = useState(source);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const closeEditorRef = useRef<(() => void) | null>(null);

  const [prevSource, setPrevSource] = useState(source);
  if (prevSource !== source) {
    setPrevSource(source);
    setLocalSource(source);
  }
  useEffect(() => () => closeEditorRef.current?.(), []);

  // Always patch the latest options: the draw.io editor saves asynchronously and Grafana
  // merges the whole flowcharts array, so an old snapshot would revert other changes.
  const latest = useRef({ value, onChange });
  useLayoutEffect(() => {
    latest.current = { value, onChange };
  });
  const update = (patch: Partial<TFlowchartData>) => {
    const current = normalizeFlowchartHandlerData(latest.current.value);
    const flowcharts = [...current.flowcharts];
    flowcharts[0] = { ...(flowcharts[0] ?? normalizeFlowchartData({})), ...patch };
    latest.current.onChange({ flowcharts });
  };

  const [panelEditError, setPanelEditError] = useState<string | null>(null);
  const invalidLocationLines = useMemo(() => parseLocationsText(fc.map.locations).invalid, [fc.map.locations]);
  const updateMap = (patch: Partial<TMapOptions>) => update({ map: { ...fc.map, ...patch } });
  const frames = controller?.getFrames() ?? [];
  const refIds = [...new Set(frames.map((f) => f.refId).filter((r): r is string => !!r))];
  const mapFields = getFrameFieldNames(frames, fc.map.query);
  // background image
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [imageNote, setImageNote] = useState<string | null>(null);
  const isDataImage = !!fc.bgImage && fc.bgImage.startsWith('data:');

  const commitSource = (text: string, type: TSourceTypeKeys = fc.type) => {
    if (type === 'xml') {
      const err = isDrawioLoaded() ? XGraph.validateXml(text) : null;
      setSourceError(err);
      if (err) {
        return;
      }
      update({ xml: text });
    } else {
      setSourceError(null);
      update({ csv: text });
    }
  };

  const checkUrl = (url: string) => {
    setDownloadMsg(null);
    const replaced = context.replaceVariables ? context.replaceVariables(url, undefined, 'text') : url;
    downloadSource(replaced)
      .then((text) => {
        if (fc.type === 'xml') {
          const err = isDrawioLoaded() ? XGraph.validateXml(text) : null;
          setDownloadMsg(err ? t('Response is an invalid Xml definition ({error})', { error: err }) : null);
        }
      })
      .catch((error) => setDownloadMsg(`${error && error.message ? error.message : error}`));
    update({ url });
  };

  const editDraw = () => {
    closeEditorRef.current?.();
    setEditing(true);
    closeEditorRef.current = openDrawioEditor(
      fc.editorUrl,
      fc.editorTheme,
      fc.xml,
      (xml) => update({ xml }),
      () => {
        setEditing(false);
        closeEditorRef.current = null;
      }
    );
  };

  return (
    <div data-testid="fc-flowchart-editor">
      <LanguagePicker />
      <SectionTitle title="Definition" />
      <Row label="Download source">
        <InlineSwitch
          aria-label="Download source"
          value={fc.download}
          onChange={(e) => update({ download: e.currentTarget.checked })}
        />
      </Row>
      <Row label="Source type">
        <Picker
          aria-label="Source type"
          value={fc.type}
          options={CONSTANTS.SOURCE_TYPES as Array<{ text: string; value: TSourceTypeKeys }>}
          onChange={(type) => {
            setSourceError(null);
            update({ type });
          }}
          width={12}
        />
      </Row>
      {fc.download ? (
        <>
          <Row label="URL" title="This service should respond with a xml/plain response containing mxgraph syntax">
            <UrlInput value={fc.url} onCommit={checkUrl} />
          </Row>
          {downloadMsg && <div className={styles.error}>{downloadMsg}</div>}
        </>
      ) : (
        <>
          <Row label="Editor Url & Theme" title="Address and theme of editor when click on button edit draw">
            <Input
              aria-label="Editor url"
              defaultValue={fc.editorUrl}
              key={fc.editorUrl}
              placeholder="https://embed.diagrams.net"
              onBlur={(e) => e.currentTarget.value !== fc.editorUrl && update({ editorUrl: e.currentTarget.value })}
              className={styles.grow}
            />
            <Picker
              aria-label="Editor theme"
              value={fc.editorTheme}
              options={CONSTANTS.DIOTHEME_TYPES}
              onChange={(editorTheme) => update({ editorTheme })}
              width={12}
            />
          </Row>
          <div className={styles.label}>{t('Source content ({type})', { type: fc.type === 'xml' ? 'draw.io XML' : 'draw.io CSV' })}</div>
          <TextArea
            aria-label="Source content"
            rows={10}
            value={localSource}
            placeholder={
              fc.type === 'xml'
                ? t('This text should respect xml/plain mxgraph syntax')
                : t('This text should respect csv draw.io syntax') + '\nhttps://drawio-app.com/import-from-csv-to-drawio'
            }
            onChange={(e) => setLocalSource(e.currentTarget.value)}
            onBlur={() => localSource !== source && commitSource(localSource)}
            style={{ fontFamily: 'monospace', fontSize: 11 }}
          />
          {sourceError && <div className={styles.error}>{sourceError}</div>}
          {panelEditError && <div className={styles.error}>{panelEditError}</div>}
          {fc.type === 'xml' && (
            <div className={styles.row} style={{ marginTop: 4 }}>
              <Button size="sm" variant="secondary" icon="edit" onClick={editDraw} disabled={editing} tooltip={t('Open graph in draw.io')}>
                {editing ? t('Editing in draw.io…') : t('Edit Draw')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon="arrows-h"
                data-testid="fc-edit-in-panel"
                disabled={editing || !controller || controller.isEditing() || fc.download}
                tooltip={fc.download ? t('Not available with "Download source"') : t('Move, resize and edit the texts of the shapes directly in the panel')}
                onClick={() => {
                  const err = controller ? controller.startLayoutEdit(fc.xml) : t('The diagram is not loaded');
                  setPanelEditError(err);
                }}
              >
                {controller?.isEditing() ? t('Editing in panel…') : t('Edit in panel')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => update({ xml: flowchartUtils.prettify(flowchartUtils.decode(fc.xml)) })} tooltip={t('Format XML code to display or modify')}>
                {t('Prettify')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => update({ xml: flowchartUtils.minify(flowchartUtils.decode(fc.xml)) })}>
                {t('Minify')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => update({ xml: flowchartUtils.encode(fc.xml) })} tooltip={t('Zip XML definition for big XML')}>
                {t('Compress/Encode')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => update({ xml: flowchartUtils.decode(fc.xml) })} tooltip={t('Extract xml from content when compressed')}>
                {t('Extract/Decode')}
              </Button>
            </div>
          )}
        </>
      )}
      {controller?.sourceError && <div className={styles.error}>{controller.sourceError}</div>}

      <SectionTitle title="Display" />
      <Row label="Scale">
        <InlineSwitch aria-label="Scale" value={fc.scale} onChange={(e) => update({ scale: e.currentTarget.checked })} />
      </Row>
      <Row label="Center">
        <InlineSwitch aria-label="Center" value={fc.center} onChange={(e) => update({ center: e.currentTarget.checked })} />
      </Row>
      <Row label="Grid">
        <InlineSwitch aria-label="Grid" value={fc.grid} onChange={(e) => update({ grid: e.currentTarget.checked })} />
      </Row>
      <Row label="Default colors" title="Colors of the text, lines and edge label background without explicit color in the diagram">
        <Picker
          aria-label="Default colors"
          value={fc.colors}
          options={[
            { text: 'Grafana theme', value: 'auto' },
            { text: 'Light (draw.io light)', value: 'light' },
            { text: 'Dark (draw.io dark)', value: 'dark' },
          ]}
          onChange={(colors: any) => update({ colors })}
        />
      </Row>
      <Row label="Bg Color">
        <div className={styles.grow}>
          <ColorPickerInput
            value={fc.bgColor ?? ''}
            placeholder={t('none')}
            onChange={(color) => update({ bgColor: color ? color : null })}
          />
        </div>
        {fc.bgColor && (
          <Button size="sm" variant="secondary" fill="text" icon="times" aria-label="Clear background color" onClick={() => update({ bgColor: null })} />
        )}
      </Row>
      <Row label="Bg Image" title="URL or uploaded file. Drawn behind the graph. Clear Bg Color, which paints over it">
        <Input
          aria-label="Bg Image URL"
          key={isDataImage ? 'data' : fc.bgImage ?? ''}
          defaultValue={isDataImage ? '' : fc.bgImage ?? ''}
          placeholder={isDataImage ? t('Embedded image') : 'https://…'}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim();
            if (v !== (isDataImage ? '' : fc.bgImage ?? '') && !(isDataImage && v === '')) {
              update({ bgImage: v ? v : null });
            }
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          data-testid="bg-image-file"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!file) {
              return;
            }
            const reader = new FileReader();
            reader.onload = () => {
              update({ bgImage: String(reader.result) });
              setImageNote(
                file.size > 512 * 1024
                  ? t('Embedded {size} KB: it is saved in the dashboard JSON, a smaller file or a URL is lighter', { size: Math.round(file.size / 1024) })
                  : null
              );
            };
            reader.onerror = () => setImageNote(t('Unable to read the file'));
            reader.readAsDataURL(file);
          }}
        />
        <Button size="sm" variant="secondary" icon="upload" onClick={() => fileInputRef.current?.click()}>
          {t('Upload')}
        </Button>
        {fc.bgImage && (
          <Button
            size="sm"
            variant="secondary"
            fill="text"
            icon="times"
            aria-label="Clear background image"
            onClick={() => {
              setImageNote(null);
              update({ bgImage: null });
            }}
          />
        )}
      </Row>
      {imageNote && <div className={styles.muted}>{imageNote}</div>}
      {fc.bgImage && (
        <>
          <Row label="Image fit">
            <Picker
              aria-label="Image fit"
              value={fc.bgImageFit}
              options={[
                { text: 'Cover (fill, crop)', value: 'cover' },
                { text: 'Contain (whole image)', value: 'contain' },
                { text: 'Stretch', value: 'fill' },
                { text: 'Tile', value: 'tile' },
              ]}
              onChange={(bgImageFit: any) => update({ bgImageFit })}
            />
          </Row>
          <Row label="Image opacity" title="0 to 100">
            <Input
              aria-label="Image opacity"
              type="number"
              min={0}
              max={100}
              width={10}
              key={fc.bgImageOpacity}
              defaultValue={fc.bgImageOpacity}
              onBlur={(e) => {
                const n = Math.min(100, Math.max(0, Number(e.currentTarget.value)));
                if (isFinite(n) && n !== fc.bgImageOpacity) {
                  update({ bgImageOpacity: n });
                }
              }}
            />
            <span className={styles.muted}>%</span>
          </Row>
        </>
      )}
      {!fc.scale && (
        <Row label="Zoom" title="Zoom graph, if scale is unchecked. if < 100% : reduce graph, >100% increase graph">
          <Input
            aria-label="Zoom"
            defaultValue={fc.zoom}
            key={fc.zoom}
            placeholder="100%"
            width={10}
            onBlur={(e) => e.currentTarget.value !== fc.zoom && update({ zoom: e.currentTarget.value })}
          />
        </Row>
      )}

      <SectionTitle title="Map background" />
      <Row label="Map" title="Shows a map behind the diagram and places the shapes at the coordinates of the hosts">
        <InlineSwitch aria-label="Map background" value={fc.map.enabled} onChange={(e) => updateMap({ enabled: e.currentTarget.checked })} />
      </Row>
      {fc.map.enabled && (
        <>
          <Row label="Provider">
            <Picker
              aria-label="Map provider"
              value={fc.map.provider}
              options={[
                { text: 'OpenStreetMap', value: 'osm' },
                { text: 'Google Maps', value: 'google' },
                { text: 'Custom tiles (XYZ)', value: 'xyz' },
              ]}
              onChange={(provider: any) => updateMap({ provider })}
            />
          </Row>
          {fc.map.provider === 'google' && (
            <>
              <Row label="API key" title="Google Map Tiles API key. It is stored in the dashboard: restrict it to the address of your Grafana (HTTP referrer) in Google Cloud">
                <SuggestInput aria-label="Google API key" value={fc.map.googleKey} placeholder="AIza…" onCommit={(googleKey) => updateMap({ googleKey: googleKey.trim() })} />
              </Row>
              <Row label="Map type">
                <Picker
                  aria-label="Google map type"
                  value={fc.map.googleType}
                  options={[
                    { text: 'Roadmap', value: 'roadmap' },
                    { text: 'Satellite', value: 'satellite' },
                    { text: 'Terrain', value: 'terrain' },
                  ]}
                  onChange={(googleType: any) => updateMap({ googleType })}
                />
              </Row>
            </>
          )}
          {fc.map.provider === 'xyz' && (
            <>
              <Row label="Tile URL" title="Template with {z} {x} {y}, e.g. https://tiles.example.com/{z}/{x}/{y}.png">
                <SuggestInput aria-label="Tile URL" value={fc.map.xyzUrl} placeholder="https://…/{z}/{x}/{y}.png" onCommit={(xyzUrl) => updateMap({ xyzUrl: xyzUrl.trim() })} />
              </Row>
              <Row label="Attribution">
                <SuggestInput aria-label="Tile attribution" value={fc.map.xyzAttribution} placeholder="© …" onCommit={(xyzAttribution) => updateMap({ xyzAttribution })} />
              </Row>
            </>
          )}
          <div className={styles.hint}>
            {t('Locations: a query returning one row per host with host, latitude and longitude columns (e.g. SQL on the Zabbix table host_inventory). Columns are detected by name when left empty.')}
          </div>
          <Row label="Query" title="refId of the query with the locations (empty: the first table with latitude/longitude columns)">
            <SuggestInput aria-label="Locations query" value={fc.map.query} placeholder="auto" suggestions={refIds} onCommit={(query) => updateMap({ query: query.trim() })} />
          </Row>
          <Row label="Host column">
            <SuggestInput aria-label="Host column" value={fc.map.hostField} placeholder="auto (host, name…)" suggestions={mapFields} onCommit={(hostField) => updateMap({ hostField: hostField.trim() })} />
          </Row>
          <Row label="Latitude column">
            <SuggestInput aria-label="Latitude column" value={fc.map.latField} placeholder="auto (lat, latitude…)" suggestions={mapFields} onCommit={(latField) => updateMap({ latField: latField.trim() })} />
          </Row>
          <Row label="Longitude column">
            <SuggestInput aria-label="Longitude column" value={fc.map.lonField} placeholder="auto (lon, lng, longitude…)" suggestions={mapFields} onCommit={(lonField) => updateMap({ lonField: lonField.trim() })} />
          </Row>
          <div className={styles.label}>{t('Locations (host;lat;lon)')}</div>
          <TextArea
            aria-label="Pasted locations"
            data-testid="fc-map-locations"
            rows={5}
            key={fc.map.locations}
            defaultValue={fc.map.locations}
            placeholder={'# host;lat;lon\nsrv-madrid;40.4168;-3.7038\nsrv-lisboa;38,7223;-9,1393'}
            onBlur={(e) => e.currentTarget.value !== fc.map.locations && updateMap({ locations: e.currentTarget.value })}
          />
          <div className={styles.hint}>
            {t('One host per line: host;lat;lon (also separated by comma or tab). Lines starting with # are ignored. The query wins over this table for the same host.')}
          </div>
          {invalidLocationLines.length > 0 && (
            <div className={styles.error} data-testid="fc-map-locations-invalid">
              {t('Invalid lines (ignored): {lines}', {
                lines: invalidLocationLines.slice(0, 20).join(', ') + (invalidLocationLines.length > 20 ? '…' : ''),
              })}
            </div>
          )}
          <Row label="Latitude property" title="Property added to the shape in draw.io (Edit > Edit Data) with its latitude. A shape with latitude and longitude properties is placed there, whatever its host">
            <SuggestInput aria-label="Latitude property" value={fc.map.latProperty} placeholder="lat" onCommit={(latProperty) => updateMap({ latProperty: latProperty.trim() || 'lat' })} />
          </Row>
          <Row label="Longitude property" title="Property added to the shape in draw.io (Edit > Edit Data) with its longitude. A shape with latitude and longitude properties is placed there, whatever its host">
            <SuggestInput aria-label="Longitude property" value={fc.map.lonProperty} placeholder="lon" onCommit={(lonProperty) => updateMap({ lonProperty: lonProperty.trim() || 'lon' })} />
          </Row>
          <div className={styles.hint}>
            {t('In draw.io, select the shape, Edit > Edit Data and add the two properties with decimal degrees (e.g. lat = 40.4168, lon = -3.7038). They take precedence over the host coordinates.')}
          </div>
          <Row label="Host of a shape" title="Where the host name of each shape is read (case insensitive). With 'Rule name' or 'Shape property' the text of the shape is free">
            <Picker
              aria-label="Match shapes by"
              value={fc.map.matchBy}
              options={[
                { text: 'Shape text', value: 'label' },
                { text: 'Shape id', value: 'id' },
                { text: 'Shape property', value: 'property' },
                { text: 'Rule name', value: 'rule' },
              ]}
              onChange={(matchBy: any) => updateMap({ matchBy })}
            />
          </Row>
          {fc.map.matchBy === 'property' && (
            <Row label="Property" title="Property added to the shape in draw.io (Edit > Edit Data) with the host name">
              <SuggestInput aria-label="Host property" value={fc.map.mapProperty} placeholder="host" onCommit={(mapProperty) => updateMap({ mapProperty: mapProperty.trim() || 'host' })} />
            </Row>
          )}
          {fc.map.matchBy === 'rule' && (
            <div className={styles.hint}>{t('The shapes of a rule are placed on the host whose name is the name of the rule (first rule when a shape is in several).')}</div>
          )}
          <Row label="Fit to hosts" title="Initial view showing all the hosts. Off: the center and zoom below">
            <InlineSwitch aria-label="Fit to hosts" value={fc.map.fit} onChange={(e) => updateMap({ fit: e.currentTarget.checked })} />
          </Row>
          {!fc.map.fit && (
            <Row label="Center / zoom">
              <Input aria-label="Center latitude" type="number" width={10} key={`lat${fc.map.centerLat}`} defaultValue={fc.map.centerLat} onBlur={(e) => Number(e.currentTarget.value) !== fc.map.centerLat && updateMap({ centerLat: Number(e.currentTarget.value) })} />
              <Input aria-label="Center longitude" type="number" width={10} key={`lon${fc.map.centerLon}`} defaultValue={fc.map.centerLon} onBlur={(e) => Number(e.currentTarget.value) !== fc.map.centerLon && updateMap({ centerLon: Number(e.currentTarget.value) })} />
              <Input aria-label="Zoom level" type="number" width={7} key={`z${fc.map.zoom}`} defaultValue={fc.map.zoom} onBlur={(e) => Number(e.currentTarget.value) !== fc.map.zoom && updateMap({ zoom: Number(e.currentTarget.value) })} />
              <Button
                size="sm"
                variant="secondary"
                tooltip={t('Use the current position and zoom of the map')}
                onClick={() => {
                  const v = controller?.getMapView();
                  if (v) {
                    updateMap({ centerLat: v.lat, centerLon: v.lon, zoom: v.zoom });
                  }
                }}
              >
                {t('Use current view')}
              </Button>
            </Row>
          )}
          {Object.keys(fc.map.offsets).length > 0 && (
            <Row label="Moved shapes" title="Shapes moved with 'Edit in panel' keep their distance from their host">
              <span className={styles.muted}>{t('{n} moved from their host position', { n: Object.keys(fc.map.offsets).length })}</span>
              <Button size="sm" variant="secondary" onClick={() => updateMap({ offsets: {} })}>
                {t('Reset positions')}
              </Button>
            </Row>
          )}
          {controller?.mapStatus && (
            <div className={controller.mapStatus.error ? styles.error : styles.muted} data-testid="fc-map-status">
              {controller.mapStatus.error
                ? controller.mapStatus.error
                : t('{locations} hosts with coordinates, {placed} placed on shapes', {
                    locations: controller.mapStatus.locations,
                    placed: controller.mapStatus.placed,
                  }) +
                  (controller.mapStatus.placedByProperty > 0
                    ? t('. {n} shapes placed by their own coordinates', { n: controller.mapStatus.placedByProperty })
                    : '') +
                  (controller.mapStatus.unmatched.length > 0
                    ? t('. Without shape: {hosts}', {
                        hosts: controller.mapStatus.unmatched.slice(0, 10).join(', ') + (controller.mapStatus.unmatched.length > 10 ? '…' : ''),
                      })
                    : '')}
            </div>
          )}
        </>
      )}

      <ImportPanel controller={controller} />

      <SectionTitle title="Other options" />
      <Row label="Lock" title="Disable selection/moves of shapes in the panel">
        <InlineSwitch aria-label="Lock" value={fc.lock} onChange={(e) => update({ lock: e.currentTarget.checked })} />
      </Row>
      <Row label="Allow draw.io source" title="Allow downloads of images from draw.io">
        <InlineSwitch aria-label="Allow draw.io source" value={fc.allowDrawio} onChange={(e) => update({ allowDrawio: e.currentTarget.checked })} />
      </Row>
      <Row label="Enable animation" title="Enable animation in flowcharting like fade colors">
        <InlineSwitch aria-label="Enable animation" value={fc.enableAnim} onChange={(e) => update({ enableAnim: e.currentTarget.checked })} />
      </Row>
      <Row label="Tooltip" title="Enable tooltip">
        <InlineSwitch aria-label="Tooltip" value={fc.tooltip} onChange={(e) => update({ tooltip: e.currentTarget.checked })} />
      </Row>
    </div>
  );
};

const UrlInput: React.FC<{ value: string; onCommit: (v: string) => void }> = ({ value, onCommit }) => {
  const [local, setLocal] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setLocal(value);
  }
  return (
    <Input
      aria-label="Source url"
      value={local}
      onChange={(e) => setLocal(e.currentTarget.value)}
      onBlur={() => local !== value && onCommit(local)}
      onKeyDown={(e) => e.key === 'Enter' && local !== value && onCommit(local)}
    />
  );
};

/** Imports the JSON of a FlowCharting 0.9.0 panel: replaces rules and diagram in one update */
const ImportPanel: React.FC<{ controller: ReturnType<typeof useController> }> = ({ controller }) => {
  const styles = useStyles2(getCommonStyles);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [parsed, setParsed] = useState<FlowchartingOptions | null>(null);

  const prepare = () => {
    setDone(false);
    const r = parseImportedPanel(text);
    if ('error' in r) {
      setError(t(r.error));
      setConfirming(false);
      setParsed(null);
      return;
    }
    if (!controller) {
      setError(t('The diagram is not loaded'));
      return;
    }
    setError(null);
    setParsed(r.options);
    setConfirming(true);
  };
  const apply = () => {
    if (!parsed || !controller) {
      return;
    }
    if (!controller.replaceOptions(parsed)) {
      setError(t('Unable to replace the options: the panel is not ready'));
    } else {
      setError(null);
      setDone(true);
      setText('');
    }
    setConfirming(false);
    setParsed(null);
  };

  return (
    <details data-testid="fc-import-section">
      <summary className={styles.sectionTitle} style={{ cursor: 'pointer' }}>
        <span>{t('Import from FlowCharting 0.9.0')}</span>
      </summary>
      <div className={styles.muted}>
        {t('Paste the JSON of the panel (Panel menu > Inspect > Panel JSON in the old dashboard) or only its options.')}
      </div>
      <TextArea
        aria-label="Panel JSON to import"
        data-testid="fc-import-text"
        rows={6}
        value={text}
        onChange={(e) => {
          setText(e.currentTarget.value);
          setConfirming(false);
          setDone(false);
        }}
      />
      {!confirming && (
        <Button size="sm" variant="secondary" data-testid="fc-import-apply" disabled={text.trim() === ''} onClick={prepare}>
          {t('Import')}
        </Button>
      )}
      {confirming && (
        <div>
          <div className={styles.muted}>{t('This replaces ALL the current rules and the diagram. Continue?')}</div>
          <Button size="sm" variant="destructive" data-testid="fc-import-confirm" onClick={apply}>
            {t('Replace rules and diagram')}
          </Button>{' '}
          <Button size="sm" variant="secondary" onClick={() => setConfirming(false)}>
            {t('Cancel')}
          </Button>
        </div>
      )}
      {error && <div className={styles.error} data-testid="fc-import-error">{error}</div>}
      {done && <div className={styles.muted} data-testid="fc-import-done">{t('Imported: rules and diagram replaced')}</div>}
    </details>
  );
};
