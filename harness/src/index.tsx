import './boot';
import React, { useEffect, useReducer, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as emotionCss from '@emotion/css';
import * as lodash from 'lodash';
import { cloneDeep, defaults, get as lodashGet } from 'lodash';
import * as grafanaData from '@grafana/data';
import {
  DataHoverClearEvent,
  DataHoverEvent,
  FieldType,
  LoadingState,
  PanelOptionsEditorBuilder,
  PanelPlugin,
  toDataFrame,
  dateTime,
  DashboardCursorSync,
} from '@grafana/data';
import * as grafanaUi from '@grafana/ui';
import { Field, GlobalStyles, ThemeContext } from '@grafana/ui';
import { config, getAppEvents, setAppEvents, setPluginImportUtils } from '@grafana/runtime';
import { EventBusSrv } from '@grafana/data';
setAppEvents(new EventBusSrv() as any);
import {
  behaviors,
  CustomVariable,
  EmbeddedScene,
  SceneDataNode,
  SceneFlexItem,
  SceneFlexLayout,
  SceneTimeRange,
  SceneVariableSet,
  VizPanel,
  sceneGraph,
} from '@grafana/scenes';

const PLUGIN_ID = 'flowcharting-react-panel';

// Grafana core registers the standard field options at startup (public/app/core/components/OptionsUI/registry.tsx);
// replica of "Display name" (the only one the plugin enables)
(grafanaData as any).standardFieldConfigEditorRegistry.setInit(() => [
  {
    id: 'displayName',
    path: 'displayName',
    name: 'Display name',
    description: 'Change the field or series name',
    editor: () => null,
    override: () => null,
    process: (grafanaData as any).displayNameOverrideProcessor,
    settings: { placeholder: 'none', expandTemplateVars: true },
    shouldApply: () => true,
    category: ['Standard options'],
  },
]);
const BASE = `${window.location.origin}/public/plugins/${PLUGIN_ID}/`;
const w = window as any;
w.__harnessErrors = [];
window.addEventListener('error', (e) => w.__harnessErrors.push(String(e.message)));

/* ---------------- AMD loader emulating Grafana's SystemJS loading ---------------- */
async function loadPlugin(): Promise<PanelPlugin> {
  const url = `${BASE}module.js`;
  const code = await (await fetch(url)).text();
  const deps: Record<string, any> = {
    react: React,
    '@emotion/css': emotionCss,
    '@grafana/data': grafanaData,
    '@grafana/ui': grafanaUi,
    '@grafana/runtime': await import('@grafana/runtime'),
    lodash,
    module: { uri: url },
  };
  return new Promise((resolve, reject) => {
    const define = (names: string[], factory: (...args: any[]) => any) => {
      try {
        const missing = names.filter((n) => !(n in deps));
        if (missing.length) {
          throw new Error('Missing externals: ' + missing.join(','));
        }
        const exports = factory(...names.map((n) => deps[n]));
        resolve(exports.plugin);
      } catch (e) {
        reject(e);
      }
    };
    (define as any).amd = true;
    // eslint-disable-next-line no-new-func
    new Function('define', code)(define);
  });
}

/* ---------------- Grafana 13.2.4 migration handlers (copied logic) ---------------- */
const mustKeepProps = new Set([
  'id', 'gridPos', 'type', 'title', 'scopedVars', 'repeat', 'repeatPanelId', 'repeatDirection', 'repeatedByRow', 'minSpan',
  'collapsed', 'panels', 'targets', 'datasource', 'timeFrom', 'timeShift', 'hideTimeOverride', 'description', 'links',
  'fullscreen', 'isEditing', 'hasRefreshed', 'events', 'cacheTimeout', 'queryCachingTTL', 'cachedPluginOptions',
  'transparent', 'pluginVersion', 'queryRunner', 'transformations', 'fieldConfig', 'maxDataPoints', 'interval',
  'replaceVariables', 'libraryPanel', 'getDisplayTitle', 'configRev', 'key',
]);
const notPersisted = new Set(['events', 'isEditing', 'isInView', 'hasRefreshed', 'cachedPluginOptions', 'plugin', 'queryRunner', 'replaceVariables', 'configRev', 'hasSavedPanelEditChange', 'getDisplayTitle', 'dataSupport', 'key', 'isNew', 'refreshWhenInView']);
function getOptionsToRemember(model: any) {
  return Object.keys(model).reduce((acc: any, p) => (notPersisted.has(p) || mustKeepProps.has(p) ? acc : { ...acc, [p]: model[p] }), {});
}
// public/app/features/dashboard-scene/serialization/angularMigration.ts getAngularPanelMigrationHandler
function v1Handler(oldModel: any) {
  return (panel: any, plugin: any) => {
    if (!oldModel.options || Object.keys(oldModel.options).length === 0) {
      defaults(panel, getOptionsToRemember(oldModel));
    }
  };
}
// apps/dashboard/pkg/migration/conversion/v1_to_v2alpha1.go extractAngularOptions + getV2AngularMigrationHandler
const knownPanelProperties = new Set(['type', 'id', 'pluginVersion', 'targets', 'title', 'description', 'transparent', 'datasource', 'gridPos', 'links', 'repeat', 'repeatDirection', 'maxPerRow', 'maxDataPoints', 'transformations', 'interval', 'timeFrom', 'timeShift', 'hideTimeOverride', 'timeCompare', 'libraryPanel', 'cacheTimeout', 'queryCachingTTL', 'options', 'fieldConfig', 'autoMigrateFrom']);
function toV2Options(panelJson: any) {
  const originalOptions: any = {};
  Object.keys(panelJson).forEach((k) => {
    if (!knownPanelProperties.has(k)) {
      originalOptions[k] = panelJson[k];
    }
  });
  const options = { ...(panelJson.options || {}) };
  if (Object.keys(originalOptions).length > 0) {
    options.__angularMigration = { autoMigrateFrom: panelJson.type, originalOptions };
  }
  return options;
}
function v2Handler(migrationData: any) {
  return (panel: any) => {
    const { originalOptions } = migrationData;
    if (originalOptions && Object.keys(originalOptions).length > 0) {
      defaults(panel, originalOptions);
    }
  };
}

/* ---------------- Fixtures ---------------- */
interface Fixture {
  panel: any;
  frames?: any[];
  mode?: 'v1' | 'v2' | 'react';
  variables?: Record<string, string[]>;
  panels?: number;
}

function buildFrames(defs: any[] | undefined) {
  return (defs || []).map((d) =>
    toDataFrame({
      refId: d.refId,
      name: d.name,
      fields: d.fields.map((f: any) => ({ name: f.name, type: (f.type as FieldType) || FieldType.number, values: f.values, config: f.config || {}, labels: f.labels })),
    })
  );
}

function makeData(frames: any[]) {
  return {
    state: LoadingState.Done,
    series: frames,
    timeRange: { from: dateTime(0), to: dateTime(10000), raw: { from: 'now-1h', to: 'now' } },
  } as any;
}

function buildViz(fixture: Fixture, plugin: PanelPlugin, index: number): VizPanel {
  const json = cloneDeep(fixture.panel);
  const mode = fixture.mode || 'v1';
  let options: any = json.options || {};
  let handler: any = undefined;
  if (mode === 'v1') {
    handler = v1Handler(json);
  } else if (mode === 'v2') {
    const raw = toV2Options(json);
    const am = raw.__angularMigration;
    delete raw.__angularMigration;
    options = raw;
    handler = am ? v2Handler(am) : undefined;
  }
  return new VizPanel({
    key: `panel-${index}`,
    pluginId: PLUGIN_ID,
    title: json.title || 'Flowchart',
    options,
    fieldConfig: json.fieldConfig || { defaults: {}, overrides: [] },
    pluginVersion: json.pluginVersion,
    $data: new SceneDataNode({ data: makeData(buildFrames(fixture.frames)) }),
    _UNSAFE_customMigrationHandler: handler,
  });
}

/* ---------------- Options pane (emulation of getVisualizationOptions2) ---------------- */
function setOptionImmutably(options: any, path: string, value: any) {
  const [key, ...rest] = path.split('.');
  if (!rest.length) {
    return { ...options, [key]: value };
  }
  const current = options[key] && typeof options[key] === 'object' ? options[key] : {};
  return { ...options, [key]: setOptionImmutably(current, rest.join('.'), value) };
}

const OptionsPane: React.FC<{ viz: VizPanel }> = ({ viz }) => {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    const sub = viz.subscribeToState(() => force());
    const dataSub = sceneGraph.getData(viz).subscribeToState(() => force());
    return () => {
      sub.unsubscribe();
      dataSub.unsubscribe();
    };
  }, [viz]);
  const plugin = viz.getPlugin();
  if (!plugin) {
    return <div>loading plugin…</div>;
  }
  const options = viz.state.options as any;
  const data = sceneGraph.getData(viz).state.data;
  const context: any = {
    data: data?.series ?? [],
    options,
    instanceState: (viz.state as any)._pluginInstanceState,
    replaceVariables: viz.interpolate,
    eventBus: undefined,
  };
  const builder = new PanelOptionsEditorBuilder<any>();
  const supplier = plugin.getPanelOptionsSupplier();
  supplier(builder, context);
  const items = builder.getItems();
  return (
    <div style={{ width: 460, padding: 8, overflow: 'auto', maxHeight: '100vh' }} data-testid="options-pane">
      {items.map((item: any) => {
        const Editor = item.editor;
        return (
          <section key={item.id} data-testid={`category-${item.category?.[0]}`} style={{ marginBottom: 16 }}>
            <h4 style={{ margin: '8px 0' }}>{item.category?.[0]} / {item.name}</h4>
            {/* as Grafana 13.2.4 OptionsPaneItem: <Field label htmlFor={path}> around the editor */}
            <Field label={item.name} description={item.description} htmlFor={item.path}>
              <Editor
                value={lodashGet(options, item.path)}
                item={item}
                context={context}
                id={item.path}
                onChange={(value: any) => {
                  const next = setOptionImmutably(viz.state.options, item.path, value);
                  viz.onOptionsChange(next);
                }}
              />
            </Field>
          </section>
        );
      })}
    </div>
  );
};

/* ---------------- App ---------------- */
const App: React.FC<{ scene: EmbeddedScene; vizs: VizPanel[]; showOptions: boolean }> = ({ scene, vizs, showOptions }) => {
  return (
    <ThemeContext.Provider value={config.theme2}>
      <GlobalStyles />
      <div style={{ display: 'flex', gap: 8, background: config.theme2.colors.background.canvas, minHeight: '100vh', color: config.theme2.colors.text.primary }}>
        <div style={{ flex: '0 0 820px' }}>
          <scene.Component model={scene} />
        </div>
        {showOptions && <OptionsPane viz={vizs[0]} />}
      </div>
    </ThemeContext.Provider>
  );
};

async function main() {
  const params = new URLSearchParams(window.location.search);
  const fixtureName = params.get('fixture') || 'angular-v1';
  const fixture: Fixture = await (await fetch(`/fixtures/${fixtureName}.json`)).json();
  if (params.get('mode')) {
    fixture.mode = params.get('mode') as any;
  }
  const plugin = await loadPlugin();
  plugin.meta = {
    id: PLUGIN_ID,
    name: 'FlowCharting React',
    type: 'panel',
    info: { version: '1.0.0', author: { name: 'x' }, description: '', links: [], logos: { small: '', large: '' }, screenshots: [], updated: '' },
    module: `${BASE}module.js`,
    baseUrl: `public/plugins/${PLUGIN_ID}`,
  } as any;
  setPluginImportUtils({
    importPanelPlugin: async () => plugin,
    getPanelPluginFromCache: () => plugin,
  });
  const count = fixture.panels || 1;
  const vizs = Array.from({ length: count }, (_, i) => buildViz(fixture, plugin, i));
  const variables = Object.entries(fixture.variables || {}).map(
    ([name, values]) => new CustomVariable({ name, query: values.join(','), value: values[0], text: values[0] })
  );
  const scene = new EmbeddedScene({
    $timeRange: new SceneTimeRange({ from: 'now-1h', to: 'now' }),
    $variables: new SceneVariableSet({ variables }),
    $behaviors: [new behaviors.CursorSync({ sync: DashboardCursorSync.Crosshair })],
    body: new SceneFlexLayout({
      direction: 'column',
      children: vizs.map((viz) => new SceneFlexItem({ width: 800, height: Number(params.get('height') || 450), body: viz })),
    }),
  });
  w.__h = {
    plugin,
    scene,
    vizs,
    viz: vizs[0],
    controller: (i = 0) => (vizs[i].state as any)._pluginInstanceState?.controller,
    options: (i = 0) => vizs[i].state.options,
    setOptions: (o: any, i = 0) => vizs[i].onOptionsChange(o, true),
    setFrames: (defs: any[], i = 0) => {
      const node = sceneGraph.getData(vizs[i]) as SceneDataNode;
      node.setState({ data: makeData(buildFrames(defs)) });
    },
    hover: (time: number, i = 0) => (vizs[i] as any).getPanelContext().eventBus.publish(new DataHoverEvent({ point: { time } })),
    clearHover: (i = 0) => (vizs[i] as any).getPanelContext().eventBus.publish(new DataHoverClearEvent()),
    setVariable: (name: string, value: string) => {
      const v = sceneGraph.lookupVariable(name, vizs[0]) as CustomVariable;
      v.changeValueTo(value, value);
      // DashboardScene (DashboardVariableDependency) publishes this on the app events
      getAppEvents().publish({ type: 'variables-changed', payload: { refreshAll: true, panelIds: [] } } as any);
    },
  };
  const root = createRoot(document.getElementById('root')!);
  root.render(<App scene={scene} vizs={vizs} showOptions={params.get('options') !== '0'} />);
  w.__harnessReady = true;
}

main().catch((e) => {
  console.error('HARNESS ERROR', e);
  w.__harnessErrors.push('HARNESS ' + String(e && e.stack ? e.stack : e));
  document.body.innerText = 'HARNESS ERROR ' + String(e && e.stack ? e.stack : e);
});
