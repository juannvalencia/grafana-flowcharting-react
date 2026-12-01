import { FieldType, toDataFrame } from '@grafana/data';
import { getDefaultRuleData, normalizeRuleData, normalizeRulesHandlerData, Rule } from '../core/rules';
import { MetricHandler, HoverState, __test__ } from '../core/metrics';
import { utils, GFVariables } from '../core/globals';
import { DEFAULT_XML } from '../core/defaults';
import { applyCellEdits, getStoredLabels, normalizeFlowchartData, renameCellIds } from '../core/flowchart';
import { addColor, removeColor, invertRule, moveRule, cloneRule, removeRule, addRule } from '../editors/ruleOps';

describe('Rule thresholds (same expectations as spec/rule.test.ts of 0.9.0)', () => {
  test('levels in order and inverted', () => {
    const data = getDefaultRuleData();
    data.thresholds = [50, 80];
    let rule = new Rule(data);
    expect(rule.getThresholdLevel(25)).toBe(2);
    expect(rule.getThresholdLevel(60)).toBe(1);
    expect(rule.getThresholdLevel(90)).toBe(0);
    rule = new Rule(invertRule(data, true));
    expect(rule.getThresholdLevel(25)).toBe(0);
    expect(rule.getThresholdLevel(60)).toBe(1);
    expect(rule.getThresholdLevel(90)).toBe(2);
  });

  test('colors in order and inverted', () => {
    const data = getDefaultRuleData();
    // 0.9.0 defaults: without invert, low values are critical (level 2, red)
    let rule = new Rule(data);
    expect(rule.getColorForValue(25)).toBe('rgba(245, 54, 54, 0.9)');
    expect(rule.getColorForValue(60)).toBe('rgba(237, 129, 40, 0.89)');
    expect(rule.getColorForValue(90)).toBe('rgba(50, 172, 45, 0.97)');
    // invert switch (colors reversed + invert): values of the original spec test
    rule = new Rule(invertRule(data, true));
    expect(rule.getColorForValue(25)).toBe('rgba(50, 172, 45, 0.97)');
    expect(rule.getColorForValue(60)).toBe('rgba(237, 129, 40, 0.89)');
    expect(rule.getColorForValue(90)).toBe('rgba(245, 54, 54, 0.9)');
  });

  test('gradient', () => {
    const data = { ...getDefaultRuleData(), gradient: true, invert: true, colors: ['#00ff00', '#ffff00', '#ff0000'] };
    const rule = new Rule(data);
    expect(rule.getColorForValue(10)).toBe('#00ff00');
    expect(rule.getColorForValue(90)).toBe('#ff0000');
    const mid = rule.getColorForValue(65);
    expect(mid).not.toBe('#ffff00');
    expect(mid).toMatch(/^#/);
  });

  test('string thresholds', () => {
    const data = { ...getDefaultRuleData(), type: 'string' as const, stringThresholds: ['/DOWN/', '/WARN/'] };
    const rule = new Rule(data);
    expect(rule.getThresholdLevel('DOWN')).toBe(1);
    expect(rule.getThresholdLevel('WARN')).toBe(0);
    expect(rule.getThresholdLevel('UP')).toBe(2);
  });

  test('formatted value with units and decimals', () => {
    const rule = new Rule({ ...getDefaultRuleData(), unit: 'percent', decimals: 1 });
    expect(rule.getFormattedValue(12.345)).toBe('12.3%');
    expect(rule.getFormattedValue(null)).toBe('null');
    const rule2 = new Rule({ ...getDefaultRuleData(), unit: 'bytes', decimals: null });
    expect(rule2.getFormattedValue(2048)).toBe('2 KiB');
  });

  test('value and range maps', () => {
    const vm = new Rule({
      ...getDefaultRuleData(),
      type: 'string',
      mappingType: 1,
      valueData: [{ value: '1', text: 'ON', hidden: false }, { value: 'null', text: 'N/A', hidden: false }],
    });
    expect(vm.getFormattedValue(1)).toBe('ON');
    expect(vm.getFormattedValue('1')).toBe('ON');
    expect(vm.getFormattedValue(null)).toBe('N/A');
    expect(vm.getFormattedValue(2)).toBe('2');
    const rm = new Rule({
      ...getDefaultRuleData(),
      type: 'string',
      mappingType: 2,
      rangeData: [{ from: '0', to: '10', text: 'LOW', hidden: false }, { from: '10', to: undefined, text: 'HIGH', hidden: false }],
    });
    expect(rm.getFormattedValue(5)).toBe('LOW');
    expect(rm.getFormattedValue(50)).toBe('HIGH');
  });

  test('date type', () => {
    const rule = new Rule({ ...getDefaultRuleData(), type: 'date', dateFormat: 'YYYY-MM-DD' }, { timeZone: 'utc' });
    expect(rule.getFormattedValue(Date.UTC(2020, 4, 31, 12))).toBe('2020-05-31');
  });

  test('matchMetric serie / table', () => {
    const rule = new Rule({ ...getDefaultRuleData(), pattern: '/cpu.*/' });
    expect(rule.matchMetric({ type: 'serie', getName: () => 'cpu_load' } as any)).toBe(true);
    expect(rule.matchMetric({ type: 'serie', getName: () => 'mem' } as any)).toBe(false);
    const t = new Rule({ ...getDefaultRuleData(), metricType: 'table', refId: 'B' });
    expect(t.matchMetric({ type: 'table', getName: () => 'B' } as any)).toBe(true);
  });
});

describe('Normalisation of old saved models', () => {
  test('0.7.0 style options on rule moved to maps', () => {
    const d = normalizeRuleData({
      pattern: 'x',
      style: 'strokeColor',
      colorOn: 'wc',
      shapeData: [{ pattern: 'shape1' }],
      textOn: 'co',
      textReplace: 'as',
      textData: [{ pattern: 'text1' }],
      link: true,
      linkUrl: 'http://a',
      linkData: [{ pattern: 'l1' }],
    });
    expect(d.shapeData[0]).toEqual({ pattern: 'shape1', hidden: false, metric: 0, style: 'strokeColor', colorOn: 'wc' });
    expect(d.textData[0].textOn).toBe('co');
    expect(d.textData[0].textReplace).toBe('as');
    expect(d.linkData[0].linkUrl).toBe('http://a');
  });

  test('0.2.0 shapeMaps / textMaps', () => {
    const d = normalizeRuleData({ shapeMaps: [{ pattern: 'a' }], textMaps: [{ pattern: 'b' }] });
    expect(d.shapeData.map((m) => m.pattern)).toEqual(['a']);
    expect(d.textData.map((m) => m.pattern)).toEqual(['b']);
  });

  test('hidden/eventOn/decimals 0 are kept', () => {
    const d = normalizeRuleData({ hidden: true, decimals: 0, eventData: [{ pattern: 'e', eventOn: -1, value: '0', style: 'visibility' }] });
    expect(d.hidden).toBe(true);
    expect(d.decimals).toBe(0);
    expect(d.eventData[0]).toEqual({ pattern: 'e', hidden: false, metric: 0, eventOn: -1, value: '0', style: 'visibility' });
  });

  test('rules are sorted by order', () => {
    const r = normalizeRulesHandlerData({ rulesData: [{ alias: 'b', order: 2 }, { alias: 'a', order: 1 }] });
    expect(r.rulesData.map((x) => x.alias)).toEqual(['a', 'b']);
    expect(r.rulesData.map((x) => x.order)).toEqual([1, 2]);
  });

  test('flowchart 0.3.0 format', () => {
    const f = normalizeFlowchartData({
      source: { type: 'xml', xml: { value: '<mxGraphModel/>' }, url: { value: 'http://x' } },
      options: { zoom: '50%', center: false, scale: false, lock: false, tooltip: false, grid: true, bgColor: '#000' },
    });
    expect(f.xml).toBe('<mxGraphModel/>');
    expect(f.zoom).toBe('50%');
    expect(f.center).toBe(false);
    expect(f.scale).toBe(false);
    expect(f.grid).toBe(true);
    expect(f.bgColor).toBe('#000');
  });
});

describe('Metrics (legacy conversion like MetricsPanelCtrl)', () => {
  const frame = toDataFrame({
    refId: 'A',
    name: 'cpu',
    fields: [
      { name: 'time', type: FieldType.time, values: [1000, 2000, 3000, 4000] },
      { name: 'value', type: FieldType.number, values: [10, null, 30, 20] },
    ],
  });
  const table = toDataFrame({
    refId: 'B',
    fields: [
      { name: 'Time', type: FieldType.time, values: [1000, 2000] },
      { name: 'host', type: FieldType.string, values: ['a', 'b'] },
      { name: 'v', type: FieldType.number, values: [1, 5] },
    ],
  });

  test('serie stats', () => {
    const mh = new MetricHandler();
    mh.initData([frame]);
    expect(mh.series.length).toBe(1);
    const s = mh.series[0];
    expect(s.getValue('current')).toBe(20);
    expect(s.getValue('first')).toBe(10);
    expect(s.getValue('max')).toBe(30);
    expect(s.getValue('min')).toBe(10);
    expect(s.getValue('avg')).toBe(20);
    expect(s.getValue('total')).toBe(60);
    expect(s.getValue('count')).toBe(3);
    expect(s.getValue('last_time')).toBe(4000);
    expect(s.getValue('range')).toBe(20);
    expect(s.getValue('diff')).toBe(10);
    // same counter-reset algorithm as Grafana legacy TimeSeries
    expect(s.getValue('delta')).toBe(40);
  });

  test('table stats per column', () => {
    const mh = new MetricHandler();
    mh.initData([table]);
    expect(mh.tables.length).toBe(1);
    const t = mh.tables[0];
    expect(t.getName()).toBe('B');
    expect(t.getValue('current', 'v')).toBe(5);
    expect(t.getValue('current', 'host')).toBe('b');
    expect(t.getValue('count', 'v')).toBe(2);
    expect(t.getValue('last_time', 'v')).toBe(2000);
    expect(mh.getColumnsName('B', 'table')).toEqual(['Time', 'host', 'v']);
  });

  test('graph hover returns the value at the time', () => {
    const hover = new HoverState();
    const mh = new MetricHandler(hover);
    mh.initData([frame, table]);
    hover.set(3500);
    expect(mh.series[0].getValue('current')).toBe(30);
    expect(mh.tables[0].getValue('current', 'v')).toBe(5);
    hover.set(500);
    expect(mh.series[0].getValue('current')).toBe(10);
    hover.clear();
    expect(mh.series[0].getValue('current')).toBe(20);
  });

  test('findByTime', () => {
    expect(__test__.findByTime([[1, 'a'], [2, 'b'], [3, 'c']], 2)).toBe('b');
    expect(__test__.findByTime([[1, 'a'], [2, 'b'], [3, 'c']], 2.6)).toBe('c');
    expect(__test__.findByTime([], 2)).toBeNull();
  });
});

describe('Utils', () => {
  test('default diagram is compressed and decodes to a model', () => {
    expect(utils.isencoded(DEFAULT_XML)).toBe(true);
    const xml = utils.decode(DEFAULT_XML, true, true, true);
    expect(xml.startsWith('<mxGraphModel')).toBe(true);
    expect(utils.isencoded(xml)).toBe(false);
    const enc = utils.encode(xml, true, true, true);
    expect(utils.decode(enc, true, true, true)).toBe(xml);
  });

  test('uncompressed mxfile (current draw.io format)', () => {
    const file = '<mxfile host="x"><diagram id="a" name="P"><mxGraphModel><root><mxCell id="0"/></root></mxGraphModel></diagram></mxfile>';
    expect(utils.isencoded(file)).toBe(true);
    expect(utils.decode(file, true, true, true)).toBe('<mxGraphModel><root><mxCell id="0"/></root></mxGraphModel>');
  });

  test('matchString', () => {
    expect(utils.matchString('abc', '/b/')).toBe(true);
    expect(utils.matchString('abc', 'abc')).toBe(true);
    expect(utils.matchString('abc', 'ab')).toBe(false);
    expect(utils.matchString('abc', 'a.c')).toBe(true);
    expect(utils.matchString('abc', '/[/')).toBe(false);
    expect(utils.matchString('ABC', '/abc/i')).toBe(true);
  });

  test('evalIt', () => {
    expect(utils.evalIt('1+1')).toBe(2);
    expect(utils.evalIt('5 > 3 ? 1 : 0')).toBe(1);
    expect(utils.evalIt('south')).toBe('south');
    expect(utils.evalIt('document')).toBe('document');
    expect(utils.evalIt('mxgraph.cisco.routers.router')).toBe('mxgraph.cisco.routers.router');
    expect(utils.evalIt('http://host/img.png')).toBe('http://host/img.png');
    expect(utils.evalIt('')).toBe('');
  });

  test('variables', () => {
    const v = new GFVariables((t) => t.replace('$host', 'srv1'));
    v.set('_value', 42).set('_rule', 'r');
    expect(v.replaceText('${_value} on $host ${_value} ${_rule}')).toBe('42 on srv1 42 r');
    expect(v.eval('${_value} > 40 ? 1 : 0')).toBe(1);
  });
});

describe('Rule operations of the editor', () => {
  test('add/remove colors keeps thresholds aligned', () => {
    const r = getDefaultRuleData();
    const a = addColor(r, 1);
    expect(a.colors.length).toBe(4);
    expect(a.thresholds).toEqual([50, 65, 80]);
    const b = removeColor(a, 1);
    expect(b.colors.length).toBe(3);
    expect(b.thresholds).toEqual([65, 80]);
    const c = removeColor(r, 0);
    expect(c.colors).toEqual(r.colors.slice(1));
    expect(c.thresholds).toEqual([80]);
    const d = addColor(r, 0);
    expect(d.thresholds.every((x) => isFinite(x))).toBe(true);
  });

  test('add/move/clone/remove rules renumber order', () => {
    let rules = addRule([], 'a');
    rules = addRule(rules, 'b');
    rules = moveRule(rules, 1, true);
    expect(rules.map((r) => r.pattern)).toEqual(['b', 'a']);
    rules = cloneRule(rules, 1);
    expect(rules.map((r) => r.alias)).toEqual(['myRule', 'Copy of myRule', 'myRule']);
    rules = removeRule(rules, 0);
    expect(rules.map((r) => r.order)).toEqual([1, 2]);
  });
});

describe('renameCellIds', () => {
  const xml =
    '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" parent="1" vertex="1"/><mxCell id="b" parent="1" vertex="1"/><mxCell id="e" parent="1" source="a" target="b" edge="1"/></root></mxGraphModel>';
  test('renames ids and references', () => {
    const out = renameCellIds(xml, [{ from: 'a', to: 'server' }]);
    expect(out).toContain('id="server"');
    expect(out).toContain('source="server"');
    expect(out).not.toContain('id="a"');
  });
  test('refuses duplicates', () => {
    expect(() => renameCellIds(xml, [{ from: 'a', to: 'b' }])).toThrow();
  });
});

describe('Evaluation guard (values from the data source are never executed)', () => {
  test('authored expressions are evaluated', () => {
    const v = new GFVariables().set('_value', 90).set('_formated', 'OK');
    expect(v.eval('${_value} > 50 ? 0 : 1')).toBe(0);
    expect(v.eval("'${_formated}' == 'OK' ? 1 : 0")).toBe(1);
    expect(v.eval('Math.round(${_value} / 10)')).toBe(9);
  });
  test('values are data, never code', () => {
    const payload = '[].constructor.constructor("window.__x=1")()';
    const v = new GFVariables().set('_formated', payload);
    expect(v.eval('${_formated}')).toBe(payload);
    expect((window as any).__x).toBeUndefined();
    (globalThis as any).PWNED = 'secret';
    expect(new GFVariables().set('_value', 'globalThis.PWNED').eval('${_value}')).toBe('globalThis.PWNED');
    expect(new GFVariables().set('_value', '1 ? globalThis.PWNED : 0 //').eval('${_value} > 50 ? "red" : "green"')).toBe('1 ? globalThis.PWNED : 0 // > 50 ? "red" : "green"');
    expect(new GFVariables().set('_value', 'Object.constructor').eval('${_value}(1)')).toBe('Object.constructor(1)');
    const v2 = new GFVariables((t) => t.split('$host').join('a"); x=("'));
    expect(v2.eval('"$host" == "b" ? 1 : 0')).toBe(0);
    expect(v2.eval("'$host'")).toBe('a"); x=("');
    expect(new GFVariables().set('_formated', "it's").eval("'${_formated}' == \"it's\" ? 1 : 0")).toBe(1);
    expect(new GFVariables().set('_value', '42').eval('${_value} + 1')).toBe(43);
    expect(new GFVariables().set('_formated', 'south').eval('${_formated}')).toBe('south');
  });
  test('quotes in comments or regexes cannot be used to break out of strings (audit round 3)', () => {
    (window as any).__inj = undefined;
    const payload = "'+(window.__inj=1,0)+'";
    const v = new GFVariables().set('_formated', payload);
    expect(v.eval("/* it's */ '${_formated}' == 'OK' ? 1 : 0")).toBe(0);
    expect(v.eval("/'/.test('${_formated}') ? 1 : 0")).toBe(1);
    expect(v.eval("// it's\n'${_formated}' == 'x' ? 1 : 0")).toBe(0);
    const dash = new GFVariables((t) => t.split('$host').join("'+[].constructor.constructor(`window.__inj=2`)()+'"));
    expect(dash.eval("/* it's the host */ '$host' == 'alpha' ? 'A' : 'B'")).toBe('B');
    expect((window as any).__inj).toBeUndefined();
    // references in regexes / template literals are not evaluated
    expect(new GFVariables().set('_formated', 'abc').eval('/${_formated}/.test("abc") ? 1 : 0')).toBe('/abc/.test("abc") ? 1 : 0');
    expect(new GFVariables().set('_value', 'x').eval('`${_value}`')).toBe('`x`');
    // glued to an identifier: not evaluated, as 0.9.0 (syntax error)
    expect(new GFVariables().set('_value', 90).eval('${_value}px')).toBe('90px');
    expect(new GFVariables().set('_value', 'a\u2028b').eval("'${_value}'")).toBe('a\u2028b');
  });
});

describe('Expressions with variables keep the 0.9.0 results (audit round 4)', () => {
  const vars = () =>
    new GFVariables((t) => t.split('$host').join('alpha').split('${host}').join('alpha')).set('_rule', 'CPU').set('_value', 21);
  test('text values outside quotes are not evaluated (text returned, as 0.9.0)', () => {
    expect(vars().eval('$host-${_rule}')).toBe('alpha-CPU');
    expect(vars().eval('${_rule}/$host')).toBe('CPU/alpha');
    expect(vars().eval('${host}-1')).toBe('alpha-1');
    expect(vars().eval('${_rule}+${_value}')).toBe('CPU+21');
  });
  test('numeric values behave as the textual substitution of 0.9.0', () => {
    expect(vars().eval('1${_value}')).toBe(121);
    expect(vars().eval('${_value} * 2')).toBe(42);
    expect(vars().eval('${_value} > 20 ? "on" : "off"')).toBe('on');
  });
  test('tokenization matches what is compiled (no block/object ambiguity)', () => {
    (globalThis as any).__pwn = undefined;
    const v = new GFVariables().set('_value', "'+[].constructor.constructor('globalThis.__pwn=1')()+'");
    v.eval("{}/'/+\"${_value}\"+/'/ 1");
    expect((globalThis as any).__pwn).toBeUndefined();
  });
  test('author text cannot collide with placeholders', () => {
    const v = new GFVariables().set('_value', 'zz');
    expect(v.eval("'__GFPH0__GFPH' + '${_value}'")).toBe('__GFPH0__GFPHzz');
  });
});

describe('literal values as 0.9.0 (audit round 5)', () => {
  test('null / undefined / NaN / booleans / +5 / hex', () => {
    expect(new GFVariables().set('_value', null).eval('${_value} > 50 ? 1 : 0')).toBe(0);
    expect(new GFVariables().set('_value', undefined).eval('${_value} > 50 ? 1 : 0')).toBe(0);
    expect(new GFVariables().set('_value', NaN).eval('${_value} > 50 ? 1 : 0')).toBe(0);
    expect(new GFVariables((t) => t.split('$show').join('true')).eval('$show ? 1 : 0')).toBe(1);
    expect(new GFVariables().set('_value', '+5').eval('${_value} * 2')).toBe(10);
    expect(new GFVariables().set('_value', '0x10').eval('${_value} * 2')).toBe(32);
    expect(new GFVariables().set('_value', null).set('_formated', 'a b').eval("'${_formated}' == 'a b' && ${_value} === null ? 1 : 0")).toBe(1);
  });
});

describe('quoted values keep their exact text (audit round 6)', () => {
  test.each([
    ["'${_value} V'", '2.00', '2.00 V'],
    ["'${_value}' == '1.50' ? 1 : 0", '1.50', 1],
    ["'${_value}'", '007', '007'],
    ["'${_value}'", '0x10', '0x10'],
    ["'${_value}'", '+5', '+5'],
    ["'${_value}'", ' true', ' true'],
  ])('%s with %s', (expr, value, expected) => {
    expect(new GFVariables().set('_value', value).eval(expr)).toBe(expected);
  });
  test('result does not depend on unrelated values', () => {
    const a = new GFVariables().set('_value', '2.00').set('_formated', 'x').eval("'${_value}' + '${_formated}'");
    const b = new GFVariables().set('_value', '2.00').set('_formated', '2.00').eval("'${_value}' + '${_formated}'");
    expect(a).toBe('2.00x');
    expect(b).toBe('2.002.00');
  });
  test('dashboard variable inside quotes', () => {
    expect(new GFVariables((t) => t.split('$c').join('000000')).eval("'#$c'")).toBe('#000000');
  });
});


describe('glued references fall back to the 0.9.0 textual substitution (audit round 6)', () => {
  test('number glued to a reference', () => {
    expect(new GFVariables().set('_value', '21').eval('1${_value}')).toBe(121);
    expect(new GFVariables().set('_value', '2.00').eval('1${_value}')).toBe(12);
    expect(new GFVariables().set('_value', '-5').eval('-${_value}')).toBe(5);
    expect(new GFVariables().set('_value', 'x').eval('1${_value}')).toBe('1x');
    expect(new GFVariables().set('_value', '5\n').eval('1${_value}')).toBe('15\n');
  });
});

describe('tokenizer/parser regex mismatch (audit round 7)', () => {
  const evil = "/+[]['constructor']['constructor']('globalThis.__PWN=1')()+/";
  test.each([
    "(async function(){ await /'${_formated}'/ })()",
    "(function(){ var x = 0; x\n++/'${_formated}'/.y })()",
  ])('%s does not execute the value', async (expr) => {
    (globalThis as any).__PWN = 0;
    new GFVariables().set('_formated', evil).eval(expr);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect((globalThis as any).__PWN).toBe(0);
  });
  test('string literals still work', () => {
    expect(new GFVariables().set('_formated', 'OK').eval("'${_formated}' == 'OK' ? 1 : 0")).toBe(1);
  });
});

describe('HTML-like comments (audit round 8)', () => {
  test('only numeric values use the 0.9.0 textual path', () => {
    expect(new GFVariables().set('_value', 2).eval('${_value} <!-- x')).toBe(2); // 0.9.0 textual
    expect(new GFVariables().set('_value', 'a').eval("'${_value}' <!-- x")).toBe("'a' <!-- x");
  });
});


describe('wide time series frames (user report: metrics not found)', () => {
  test('each value field is also a series', () => {
    const wide = toDataFrame({
      refId: 'A',
      fields: [
        { name: 'Time', type: FieldType.time, values: [1000, 2000] },
        { name: 'CPU srv1', type: FieldType.number, values: [10, 20] },
        { name: 'CPU srv2', type: FieldType.number, values: [30, 40] },
      ],
    });
    const mh = new MetricHandler();
    mh.initData([wide]);
    expect(mh.getNames('table')).toEqual(['A']);
    expect(mh.getNames('serie')).toEqual(['CPU srv1', 'CPU srv2']);
    expect(mh.series[1].getValue('current')).toBe(40);
  });
  test('a table with text columns is not split', () => {
    const t = toDataFrame({
      refId: 'B',
      fields: [
        { name: 'Time', type: FieldType.time, values: [1000] },
        { name: 'host', type: FieldType.string, values: ['a'] },
        { name: 'v', type: FieldType.number, values: [1] },
        { name: 'w', type: FieldType.number, values: [2] },
      ],
    });
    const mh = new MetricHandler();
    mh.initData([t]);
    expect(mh.getNames('serie')).toEqual([]);
  });
});

describe('default colors (user report: white label background, black text)', () => {
  const { resolveStyleColors } = require('../core/graph');
  const dark = { dark: true, background: '#181b1f' };
  test('default and light-dark values', () => {
    expect(resolveStyleColors('html=1;fontColor=default;labelBackgroundColor=default;', dark)).toBe(
      'html=1;fontColor=#FFFFFF;labelBackgroundColor=#181b1f;'
    );
    expect(resolveStyleColors('fontColor=light-dark(#111111, #EEEEEE);', dark)).toBe('fontColor=#EEEEEE;');
    expect(resolveStyleColors('fontColor=light-dark(#111111, #EEEEEE);', null)).toBe('fontColor=#111111;');
    expect(resolveStyleColors('fontColor=#123456;strokeColor=default', null)).toBe('fontColor=#123456;strokeColor=#000000');
    expect(resolveStyleColors('shape=default;', dark)).toBe('shape=default;');
  });
  test('option default: Grafana theme', () => {
    const { getDefaultFlowchartData, normalizeFlowchartData } = require('../core/flowchart');
    expect(getDefaultFlowchartData().colors).toBe('auto');
    expect(normalizeFlowchartData({ xml: '<x/>' }).colors).toBe('auto');
    expect(normalizeFlowchartData({ colors: 'dark' }).colors).toBe('dark');
    expect(normalizeFlowchartData({ colors: 'bogus' }).colors).toBe('auto');
  });
  test('series keep their labels for the suggestions', () => {
    const f = toDataFrame({
      refId: 'A',
      fields: [
        { name: 'Time', type: FieldType.time, values: [1] },
        { name: 'Value', type: FieldType.number, values: [2], labels: { host: 'HOST02', item: 'CPU' }, config: { displayNameFromDS: 'CPU' } },
      ],
    });
    const mh = new MetricHandler();
    mh.initData([f]);
    expect(mh.getSerieSuggestions()).toEqual([{ value: 'CPU', description: 'host: HOST02' }]);
  });
});

describe('Background image options', () => {
  it('defaults to no image, cover, 100%', () => {
    const f = normalizeFlowchartData({});
    expect(f.bgImage).toBeNull();
    expect(f.bgImageFit).toBe('cover');
    expect(f.bgImageOpacity).toBe(100);
  });
  it('keeps saved values and clamps the opacity', () => {
    const f = normalizeFlowchartData({ bgImage: 'data:image/png;base64,AAA', bgImageFit: 'tile', bgImageOpacity: 140 });
    expect(f.bgImage).toBe('data:image/png;base64,AAA');
    expect(f.bgImageFit).toBe('tile');
    expect(f.bgImageOpacity).toBe(100);
    expect(normalizeFlowchartData({ bgImageFit: 'bogus', bgImageOpacity: -5 })).toMatchObject({ bgImageFit: 'cover', bgImageOpacity: 0 });
  });
});

describe('applyCellEdits (diagram edited in the panel)', () => {
  const model =
    '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
    '<mxCell id="a" value="A ${host}" style="fillColor=#f00;" vertex="1" parent="1"><mxGeometry x="10" y="20" width="30" height="40" as="geometry"/></mxCell>' +
    '<UserObject label="B" link="http://x" id="b"><mxCell style="s" vertex="1" parent="1"><mxGeometry x="1" y="2" width="3" height="4" as="geometry"/></mxCell></UserObject>' +
    '<mxCell id="e" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>' +
    '</root></mxGraphModel>';
  const geo = '<mxGeometry x="100" y="200" width="300" height="400"/>';

  it('writes only geometry and labels of the edited cells', () => {
    const { source, missing } = applyCellEdits(model, [
      { id: 'a', geometry: geo },
      { id: 'b', value: 'New B' },
      { id: 'e', geometry: '<mxGeometry relative="1"><Array as="points"><mxPoint x="5" y="6"/></Array></mxGeometry>' },
      { id: 'zz', value: 'x' },
    ]);
    expect(missing).toEqual(['zz']);
    const doc = new DOMParser().parseFromString(source, 'text/xml');
    const a = doc.querySelector('mxCell[id="a"]')!;
    expect(a.getAttribute('value')).toBe('A ${host}');
    expect(a.getAttribute('style')).toBe('fillColor=#f00;');
    expect(a.querySelector('mxGeometry')!.getAttribute('x')).toBe('100');
    expect(a.querySelector('mxGeometry')!.getAttribute('as')).toBe('geometry');
    expect(a.querySelectorAll('mxGeometry').length).toBe(1);
    const b = doc.querySelector('UserObject[id="b"]')!;
    expect(b.getAttribute('label')).toBe('New B');
    expect(b.getAttribute('link')).toBe('http://x');
    expect(b.querySelector('mxGeometry')!.getAttribute('x')).toBe('1');
    expect(doc.querySelector('mxCell[id="e"] mxPoint')!.getAttribute('x')).toBe('5');
  });

  it('keeps the <mxfile> wrapper and the compression of the source', () => {
    const file = `<mxfile host="embed.diagrams.net"><diagram name="P1" id="d1">${model}</diagram></mxfile>`;
    const out = applyCellEdits(file, [{ id: 'a', geometry: geo }]).source;
    expect(out.startsWith('<mxfile host="embed.diagrams.net">')).toBe(true);
    expect(out).toContain('x="100"');

    const compressed = `<mxfile><diagram id="d1">${utils.encode(model, true, true, true)}</diagram></mxfile>`;
    const out2 = applyCellEdits(compressed, [{ id: 'a', geometry: geo }]).source;
    expect(out2).not.toContain('mxGraphModel');
    expect(utils.decode(out2, true, true, true)).toContain('x="100"');

    const raw = utils.encode(model, true, true, true);
    const out3 = applyCellEdits(raw, [{ id: 'b', value: 'Z' }]).source;
    expect(utils.decode(out3, true, true, true)).toContain('label="Z"');
  });

  it('lists the stored labels (before variables are replaced)', () => {
    const labels = getStoredLabels(model);
    expect(labels.get('a')).toBe('A ${host}');
    expect(labels.get('b')).toBe('B');
  });
});

describe('Map background: locations from a query', () => {
  const { extractLocations } = require('../core/geo');
  const { normalizeMapOptions } = require('../core/flowchart');
  const frame = (refId: string, fields: any[]) => toDataFrame({ refId, fields });
  const sql = frame('LOC', [
    { name: 'host', type: FieldType.string, values: ['Madrid', 'BCN', 'bad', 'empty'] },
    { name: 'location_lat', type: FieldType.string, values: ['40.41', '41,38', '999', ''] },
    { name: 'location_lon', type: FieldType.string, values: ['-3.70', '2.16', '1', '2'] },
  ]);
  const metrics = frame('A', [
    { name: 'Time', type: FieldType.time, values: [1] },
    { name: 'Value', type: FieldType.number, values: [1] },
  ]);

  it('detects the columns by name and skips invalid coordinates', () => {
    const r = extractLocations([metrics, sql], normalizeMapOptions({ enabled: true }));
    expect(r.error).toBeNull();
    expect(r.refId).toBe('LOC');
    expect(r.points).toEqual([
      { name: 'Madrid', lat: 40.41, lon: -3.7 },
      { name: 'BCN', lat: 41.38, lon: 2.16 },
    ]);
    expect(r.byName.get('bcn')).toEqual({ name: 'BCN', lat: 41.38, lon: 2.16 });
  });

  it('uses the configured query and columns, reports errors', () => {
    const custom = frame('Q', [
      { name: 'N', type: FieldType.string, values: ['x'] },
      { name: 'Y', type: FieldType.number, values: [10] },
      { name: 'X', type: FieldType.number, values: [20] },
    ]);
    const r = extractLocations([custom], normalizeMapOptions({ query: 'Q', hostField: 'N', latField: 'Y', lonField: 'X' }));
    expect(r.points).toEqual([{ name: 'x', lat: 10, lon: 20 }]);
    expect(extractLocations([metrics], normalizeMapOptions({})).error).toMatch(/latitude and longitude/);
    expect(extractLocations([sql], normalizeMapOptions({ query: 'Z' })).error).toBe('No data for the query Z');
  });

  it('normalizes the map options', () => {
    const m = normalizeMapOptions({ enabled: 1, provider: 'google', googleType: 'bad', zoom: 99, centerLat: 'x' });
    expect(m).toMatchObject({ enabled: true, provider: 'google', googleType: 'roadmap', zoom: 22, centerLat: 40.4, fit: true, matchBy: 'label' });
    expect(normalizeMapOptions(undefined).enabled).toBe(false);
    expect(normalizeMapOptions({ offsets: { a: [1, -2], b: [1], c: ['x', 1], d: 5 } }).offsets).toEqual({ a: [1, -2] });
  });
});

describe('Rule "Only this host"', () => {
  const serie = (host: string) => ({ type: 'serie', getName: () => 'Bits received', labels: { host } }) as any;
  it('keeps only the series of the host named like the rule', () => {
    const data = normalizeRuleData({ alias: 'FW Site', pattern: 'Bits received', metricType: 'serie' });
    expect(new Rule(data).matchMetric(serie('Other'))).toBe(true);
    const only = normalizeRuleData({ alias: 'fw site ', pattern: 'Bits received', metricType: 'serie', hostOnly: true });
    expect(only.hostOnly).toBe(true);
    const rule = new Rule(only);
    expect(rule.matchMetric(serie('FW Site'))).toBe(true);
    expect(rule.matchMetric(serie('Other'))).toBe(false);
    expect(normalizeRuleData({}).hostOnly).toBe(false);
    // explicit host, whatever the rule name
    const named = new Rule(normalizeRuleData({ alias: 'WAN', host: 'FW Site', pattern: 'Bits received', metricType: 'serie' }));
    expect(named.matchMetric(serie('fw site'))).toBe(true);
    expect(named.matchMetric(serie('Other'))).toBe(false);
  });
});

describe('findMxCells honours the regular expression switch (hover of a mapping)', () => {
  test('regex on: patterns match; regex off: only the exact text', async () => {
    const XGraph = (await import('../core/graph')).default;
    const fake: any = Object.create(XGraph.prototype);
    const cells: Record<string, any> = { srv1: { id: 'srv1' }, srv2: { id: 'srv2' }, db: { id: 'db' } };
    fake.getMxCells = () => cells;
    fake.getLabelCell = (c: any) => c.id;
    expect(fake.findMxCells('id', 'srv.*').map((c: any) => c.id)).toEqual(['srv1', 'srv2']);
    expect(fake.findMxCells('id', 'srv.*', true).map((c: any) => c.id)).toEqual(['srv1', 'srv2']);
    expect(fake.findMxCells('id', 'srv.*', false)).toEqual([]);
    expect(fake.findMxCells('id', 'srv1', false).map((c: any) => c.id)).toEqual(['srv1']);
    expect(fake.findMxCells('id', '/^db$/', true).map((c: any) => c.id)).toEqual(['db']);
  });
});


import { downsample, getAxisRange, getTimeLabels } from '../core/tooltip';

describe('tooltip helpers', () => {
  test('axis range includes close thresholds and respects the limits of the user', () => {
    expect(getAxisRange([1, 5], [5.5], null, null).high).toBeGreaterThan(5.5);
    expect(getAxisRange([1, 5], [500], null, null)).toEqual({});
    expect(getAxisRange([1, 5], [8], null, null)).toEqual({});
    expect(getAxisRange([1, 5], [5.5], null, 6)).toEqual({ high: 6 });
    expect(getAxisRange([], [8], null, null)).toEqual({});
  });

  test('time labels: start, middle and end', () => {
    const f = (ms: number) => `t${ms}`;
    expect(getTimeLabels([0, 50, 100], f)).toEqual(['t0', 't50', 't100']);
    expect(getTimeLabels([5], f)).toBeNull();
    expect(getTimeLabels([0, 100], null)).toBeNull();
  });
});


describe('long series', () => {
  test('downsample keeps the peaks and the valleys and the order in time', () => {
    const pts = Array.from({ length: 10000 }, (_, i) => ({ x: i, y: i === 4321 ? 1000 : i === 7777 ? -500 : Math.sin(i / 30) * 10 }));
    const out = downsample(pts, 400);
    expect(out.length).toBeLessThanOrEqual(400);
    expect(out.some((p) => p.y === 1000)).toBe(true);
    expect(out.some((p) => p.y === -500)).toBe(true);
    for (let i = 1; i < out.length; i++) {
      expect(out[i].x).toBeGreaterThan(out[i - 1].x);
    }
  });

  test('short series are not changed', () => {
    const pts = Array.from({ length: 300 }, (_, i) => ({ x: i, y: i }));
    expect(downsample(pts, 400)).toBe(pts);
  });

  test('statistics are computed on all the points, also with the hover', () => {
    const n = 10080;
    const times = Array.from({ length: n }, (_, i) => 1700000000000 + i * 60000);
    const frame = toDataFrame({
      refId: 'A',
      fields: [
        { name: 'Time', type: FieldType.time, values: times },
        { name: 'v', type: FieldType.number, values: Array.from({ length: n }, (_, i) => (i === 5000 ? 999 : i % 100)) },
      ],
    });
    const hover = new HoverState();
    const handler = new MetricHandler(hover);
    handler.initData([frame]);
    const serie = handler.series[0];
    expect(serie.getValue('max')).toBe(999);
    expect(serie.getValue('count' as any)).toBe(n);
    expect(serie.getData().length).toBe(n);
    hover.set(times[5000]);
    expect(serie.getValue('current')).toBe(999);
    hover.set(times[5000] + 30000);
    expect(serie.getValue('current')).toBe(999);
    hover.set(times[5001]);
    expect(serie.getValue('current')).toBe(5001 % 100);
    hover.set(1);
    expect(serie.getValue('current')).toBe(0);
  });
});
