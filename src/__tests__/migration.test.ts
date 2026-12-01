import * as fs from 'fs';
import * as path from 'path';
import { migrateOptions, shouldMigrate, parseImportedPanel, IMPORT_ERRORS, DATA_VERSION } from '../migration';

// Panel JSON as saved by FlowCharting 0.9.0 (Angular): options at the root of the panel
const angularPanel = {
  id: 7,
  type: 'agenty-flowcharting-panel',
  title: 'Network',
  format: 'short',
  valueName: 'current',
  newFlag: false,
  version: '0.9.0',
  graphId: 'flowchart_7',
  flowchartsData: {
    flowcharts: [
      {
        name: 'Main',
        xml: '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="srv" value="Server" parent="1" vertex="1"><mxGeometry x="10" y="10" width="80" height="40" as="geometry"/></mxCell></root></mxGraphModel>',
        csv: '',
        download: false,
        type: 'xml',
        url: 'http://<YourUrl>/<Your XML/drawio file/api>',
        zoom: '100%',
        center: true,
        scale: true,
        lock: true,
        allowDrawio: false,
        enableAnim: true,
        tooltip: false,
        grid: false,
        bgColor: '#111111',
        editorUrl: 'https://www.draw.io',
        editorTheme: 'dark',
      },
    ],
  },
  rulesData: {
    rulesData: [
      {
        order: 2,
        pattern: 'mem',
        alias: 'second',
        shapeData: [{ pattern: 'srv', hidden: false, style: 'strokeColor', colorOn: 'wc' }],
      },
      {
        order: 1,
        pattern: '/cpu.*/',
        alias: 'first',
        unit: 'percent',
        decimals: 0,
        thresholds: ['70', '90'],
        hidden: true,
        shapeData: [{ pattern: 'srv', hidden: false, style: 'fillColor', colorOn: 'a' }],
        textData: [{ pattern: 'srv', hidden: false, textReplace: 'anl', textPattern: '/.*/', textOn: 'wmd' }],
        eventData: [{ pattern: 'srv', hidden: false, style: 'blink', eventOn: 2, value: '500' }],
      },
    ],
  },
  targets: [{ refId: 'A' }],
  options: {},
};

describe('migration from the Angular plugin', () => {
  test('dashboard schema v1: root properties copied on the panel by Grafana', () => {
    expect(shouldMigrate(angularPanel as any)).toBe(true);
    const o = migrateOptions(angularPanel as any);
    expect(o.version).toBe(DATA_VERSION);
    expect(o.flowchartsData.flowcharts.length).toBe(1);
    const f = o.flowchartsData.flowcharts[0];
    expect(f.xml).toContain('srv');
    expect(f.tooltip).toBe(false);
    expect(f.bgColor).toBe('#111111');
    expect(f.editorUrl).toBe('https://www.draw.io');
    expect(o.rulesData.rulesData.map((r) => r.alias)).toEqual(['first', 'second']);
    const r = o.rulesData.rulesData[0];
    expect(r.thresholds).toEqual([70, 90]);
    expect(r.decimals).toBe(0);
    expect(r.hidden).toBe(true);
    expect(r.unit).toBe('percent');
    expect(r.eventData[0].eventOn).toBe(2);
    expect(r.textData[0].textReplace).toBe('anl');
  });

  test('dashboard schema v2: options.__angularMigration.originalOptions', () => {
    const { flowchartsData, rulesData } = angularPanel;
    const panel = {
      id: 7,
      type: 'agenty-flowcharting-panel',
      options: { __angularMigration: { autoMigrateFrom: 'agenty-flowcharting-panel', originalOptions: { flowchartsData, rulesData } } },
    };
    expect(shouldMigrate(panel as any)).toBe(true);
    const o = migrateOptions(panel as any);
    expect((o as any).__angularMigration).toBeUndefined();
    expect(o.rulesData.rulesData.length).toBe(2);
    expect(o.flowchartsData.flowcharts[0].xml).toContain('srv');
  });

  test('< 0.4.0 (styles + flowchart)', () => {
    const panel = {
      styles: [{ pattern: 'a', alias: 'old', shapeMaps: [{ pattern: 'x' }] }],
      flowchart: { source: { type: 'xml', xml: { value: '<mxGraphModel/>' }, url: { value: '' } }, options: { zoom: '100%' } },
      options: {},
    };
    const o = migrateOptions(panel as any);
    expect(o.rulesData.rulesData[0].alias).toBe('old');
    expect(o.rulesData.rulesData[0].shapeData[0].pattern).toBe('x');
    expect(o.flowchartsData.flowcharts[0].xml).toBe('<mxGraphModel/>');
  });

  test('already migrated options are kept', () => {
    const first = migrateOptions(angularPanel as any);
    const again = migrateOptions({ options: first } as any);
    expect(again).toEqual(first);
    expect(shouldMigrate({ options: first } as any)).toBe(false);
  });

  test('new panel', () => {
    const o = migrateOptions({ options: {} } as any);
    expect(o.rulesData.rulesData.length).toBe(1);
    expect(o.flowchartsData.flowcharts.length).toBe(1);
  });

  test('garbage does not throw', () => {
    expect(() => migrateOptions({ options: null, rulesData: 'x', flowchartsData: 42 } as any)).not.toThrow();
    const o = migrateOptions({ options: null, rulesData: 'x', flowchartsData: 42 } as any);
    expect(o.flowchartsData.flowcharts.length).toBe(1);
  });
});

describe('parseImportedPanel (import of a 0.9.0 panel)', () => {
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '../../harness/fixtures/angular-v1.json'), 'utf8')).panel;

  test('whole panel of a real 0.9.x dashboard', () => {
    const r = parseImportedPanel(JSON.stringify(fixture));
    expect('options' in r).toBe(true);
    const o = (r as any).options;
    expect(o.version).toBe(DATA_VERSION);
    expect(o.flowchartsData.flowcharts[0].xml).toContain('Server 1');
    expect(o.rulesData.rulesData.length).toBe(fixture.rulesData.rulesData.length);
  });

  test('only the options (rulesData / flowchartsData at the root) and options of a React panel', () => {
    const only = { rulesData: fixture.rulesData, flowchartsData: fixture.flowchartsData };
    const a = parseImportedPanel(JSON.stringify(only)) as any;
    const b = parseImportedPanel(JSON.stringify({ options: a.options })) as any;
    expect(b.options).toEqual(a.options);
  });

  test('schema v2 panel with __angularMigration', () => {
    const panel = { options: { __angularMigration: { originalOptions: { rulesData: fixture.rulesData, flowchartsData: fixture.flowchartsData } } } };
    const r = parseImportedPanel(JSON.stringify(panel)) as any;
    expect(r.options.flowchartsData.flowcharts[0].xml).toContain('Server 1');
  });

  test('errors', () => {
    expect(parseImportedPanel('   ')).toEqual({ error: IMPORT_ERRORS.empty });
    expect(parseImportedPanel('{not json')).toEqual({ error: IMPORT_ERRORS.invalid });
    expect(parseImportedPanel('[1,2]')).toEqual({ error: IMPORT_ERRORS.notObject });
    expect(parseImportedPanel('42')).toEqual({ error: IMPORT_ERRORS.notObject });
    expect(parseImportedPanel('{"title":"x","options":{}}')).toEqual({ error: IMPORT_ERRORS.nothing });
  });

  test('the text is data: nothing is evaluated', () => {
    const r = parseImportedPanel('{"rulesData":"__proto__","flowchartsData":{"flowcharts":[{"xml":"<a/>","name":"</script>"}]},"__proto__":{"x":1}}');
    expect('options' in r).toBe(true);
    expect(({} as any).x).toBeUndefined();
  });
});
