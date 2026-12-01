import { FieldType, toDataFrame } from '@grafana/data';
import {
  getRuleMetrics,
  getRuleMetricView,
  normalizeRuleData,
  normalizeRulesHandlerData,
  Rule,
} from '../core/rules';
import { HoverState, MetricHandler } from '../core/metrics';
import { StateHandler } from '../core/states';
import { addMetric, DEFAULT_EVENT_COLOR, duplicateMetric, eventStylePatch, moveMetric, removeMetric, updateMetric } from '../editors/ruleOps';

/** minimal XGraph: cells "srv" (shape) and "lbl" (text) */
function fakeGraph() {
  const cells: Record<string, any> = { srv: { id: 'srv' }, lbl: { id: 'lbl' } };
  const styles: Record<string, Record<string, any>> = { srv: {}, lbl: {} };
  const labels: Record<string, string> = { srv: 'Server', lbl: 'label' };
  const target: Record<string, any> = {
    getMxCells: () => cells,
    getId: (c: any) => c.id,
    getLabelCell: (c: any) => labels[c.id],
    setLabelCell: (c: any, v: string) => (labels[c.id] = v),
    getValuePropOfMxCell: (prop: string, c: any) => (prop === 'id' ? c.id : labels[c.id]),
    getStyleCell: (c: any, k: string) => styles[c.id][k] ?? null,
    setStyleCell: (c: any, k: string, v: any) => (styles[c.id][k] = v),
    setColorAnimCell: (c: any, k: string, v: any) => (styles[c.id][k] = v),
    setStyleAnimCell: (c: any, k: string, v: any) => (styles[c.id][k] = v),
    getSizeCell: () => ({ x: 0, y: 0, width: 10, height: 10 }),
    blinkCell: (c: any, v: number) => (styles[c.id].blink = v),
    unblinkCell: (c: any) => (styles[c.id].blink = null),
    getBlinkMxCell: (c: any) => styles[c.id].blink ?? null,
  };
  const xgraph: any = new Proxy(target, { get: (t, k: string) => (k in t ? t[k] : () => undefined) });
  return { xgraph, styles, labels, cells };
}

const serie = (name: string, value: number) =>
  toDataFrame({
    refId: 'A',
    name,
    fields: [
      { name: 'time', type: FieldType.time, values: [1000, 2000] },
      { name, type: FieldType.number, values: [value, value] },
    ],
  });

const RED = 'rgba(245, 54, 54, 0.9)';
const GREEN = 'rgba(50, 172, 45, 0.97)';

// high values are critical (level 2)
const HIGH_BAD = { invert: true, colors: [GREEN, 'rgba(237, 129, 40, 0.89)', RED] };

function twoMetricRule(extra: any = {}) {
  return normalizeRuleData({
    alias: 'srv01',
    pattern: 'cpu',
    thresholds: [50, 80],
    ...HIGH_BAD,
    shapeData: [{ pattern: 'srv', style: 'fillColor', colorOn: 'a' }],
    textData: [{ pattern: 'lbl', textOn: 'wmd', textReplace: 'content', metric: 2 }],
    eventData: [{ pattern: 'srv', style: 'blink', eventOn: 2, value: '500', metric: 1 }],
    metrics: [{ pattern: 'mem', unit: 'percent', decimals: 0, thresholds: [70, 90], tooltip: true, ...HIGH_BAD }],
    ...extra,
  });
}

function evaluate(data: any, frames: any[]) {
  const g = fakeGraph();
  const mh = new MetricHandler();
  mh.initData(frames);
  const sh = new StateHandler(g.xgraph);
  const rule = new Rule(data);
  sh.setStates([rule], mh.getMetrics());
  sh.applyStates();
  return { ...g, rule, sh };
}

describe('Rules with several metrics: saved model', () => {
  test('a rule of 0.9.0 has one metric and its mappings apply to it', () => {
    const d = normalizeRuleData({ pattern: 'cpu', shapeData: [{ pattern: 'srv' }] });
    expect(d.metrics).toEqual([]);
    expect(d.disabled).toBe(false);
    expect(d.shapeData[0].metric).toBe(0);
    expect(getRuleMetrics(d)).toHaveLength(1);
  });

  test('additional metrics are validated like the main one', () => {
    const d = twoMetricRule({ metrics: [{ pattern: 'mem', thresholds: ['70', '90'], decimals: '', aggregation: 'max' }, null, 'x', []] });
    expect(d.metrics).toHaveLength(1);
    expect(d.metrics[0].thresholds).toEqual([70, 90]);
    expect(d.metrics[0].decimals).toBe(2);
    expect(d.metrics[0].aggregation).toBe('max');
    expect((d.metrics[0] as any).shapeData).toBeUndefined();
    expect((d.metrics[0] as any).alias).toBeUndefined();
  });

  test('mappings on a metric that does not exist apply to all metrics', () => {
    const d = normalizeRuleData({ textData: [{ pattern: 'a', metric: 3 }, { pattern: 'b', metric: -1 }, { pattern: 'c', metric: 'x' }] });
    expect(d.textData.map((m) => m.metric)).toEqual([0, 0, 0]);
  });

  test('a single metric cannot stay disabled', () => {
    expect(normalizeRuleData({ disabled: true }).disabled).toBe(false);
    expect(normalizeRuleData({ disabled: true, metrics: [{ pattern: 'x' }] }).disabled).toBe(true);
  });

  test('the view of a metric keeps the shared settings of the rule', () => {
    const d = twoMetricRule();
    const v = getRuleMetricView(d, 2);
    expect(v.pattern).toBe('mem');
    expect(v.alias).toBe('srv01');
    expect(v.shapeData).toEqual(d.shapeData);
    expect(v.metrics).toEqual([]);
    expect(normalizeRulesHandlerData({ rulesData: [d] }).rulesData[0].metrics[0].pattern).toBe('mem');
  });
});

describe('Rules with several metrics: editor operations', () => {
  test('add keeps type, host and table of the main metric', () => {
    const d = addMetric(normalizeRuleData({ host: 'srv01', metricType: 'serie', pattern: 'cpu' }));
    expect(d.metrics).toHaveLength(1);
    expect(d.metrics[0].host).toBe('srv01');
    expect(d.metrics[0].pattern).toBe('');
    expect(d.pattern).toBe('cpu');
  });

  test('remove renumbers the mappings; mappings of the removed metric apply to all', () => {
    let d = twoMetricRule();
    d = addMetric(d);
    d = { ...d, linkData: [{ pattern: 'x', hidden: false, metric: 3, linkUrl: 'u', linkParams: false, linkOn: 'a' }] };
    d = removeMetric(d, 2);
    expect(d.metrics).toHaveLength(1);
    expect(d.textData[0].metric).toBe(0);
    expect(d.linkData[0].metric).toBe(2);
    expect(d.eventData[0].metric).toBe(1);
  });

  test('removing the main metric promotes the next one', () => {
    const d = removeMetric(twoMetricRule(), 1);
    expect(d.pattern).toBe('mem');
    expect(d.unit).toBe('percent');
    expect(d.metrics).toEqual([]);
    // a single metric left: every mapping applies to it (audit 11 i1)
    expect(d.textData[0].metric).toBe(0);
    expect(d.eventData[0].metric).toBe(0);
    expect(removeMetric(d, 1)).toBe(d);
  });

  test('move swaps the metrics and their mappings follow', () => {
    const d = moveMetric(twoMetricRule(), 2, true);
    expect(d.pattern).toBe('mem');
    expect(d.metrics[0].pattern).toBe('cpu');
    expect(d.textData[0].metric).toBe(1);
    expect(d.eventData[0].metric).toBe(2);
    expect(moveMetric(d, 1, true)).toBe(d);
  });

  test('duplicate inserts a copy after the metric', () => {
    const d = duplicateMetric(twoMetricRule(), 1);
    expect(getRuleMetrics(d).map((m) => m.pattern)).toEqual(['cpu', 'cpu', 'mem']);
    expect(d.textData[0].metric).toBe(3);
    expect(d.eventData[0].metric).toBe(1);
  });

  test('update stores only per-metric settings', () => {
    const d = twoMetricRule();
    const v = { ...getRuleMetricView(d, 2), aggregation: 'max' as const, alias: 'changed' };
    const r = updateMetric(d, 2, v);
    expect(r.metrics[0].aggregation).toBe('max');
    expect(r.alias).toBe('srv01');
    expect(r.aggregation).toBe('current');
  });
});

describe('Rules with several metrics: disabled metrics through the saved options (audit 11 M1)', () => {
  // the editor and the panel always read the options through normalizeRulesHandlerData
  const roundTrip = (r: any) => normalizeRulesHandlerData({ rulesData: [r] }).rulesData[0];

  test('disabling metric 2 is kept and the metric is not evaluated', () => {
    let r = roundTrip(twoMetricRule());
    r = roundTrip(updateMetric(r, 2, { ...getRuleMetricView(r, 2), disabled: true }));
    expect(r.metrics[0].disabled).toBe(true);
    const { styles, labels } = evaluate(r, [serie('cpu', 10), serie('mem', 95)]);
    expect(styles.srv.fillColor).toBe(GREEN);
    expect(labels.lbl).toBe('label');
    expect(roundTrip(updateMetric(r, 2, { ...getRuleMetricView(r, 2), disabled: false })).metrics[0].disabled).toBe(false);
  });

  test('a disabled main metric stays disabled when it is moved', () => {
    let r = roundTrip(twoMetricRule());
    r = roundTrip(updateMetric(r, 1, { ...getRuleMetricView(r, 1), disabled: true }));
    expect(r.disabled).toBe(true);
    r = roundTrip(moveMetric(r, 1, false));
    expect(r.disabled).toBe(false);
    expect(r.metrics[0].disabled).toBe(true);
    expect(r.metrics[0].pattern).toBe('cpu');
  });
});

describe('Rules with several metrics: evaluation', () => {
  test('each metric has its own thresholds; the highest level colors the shape', () => {
    const { styles, labels, rule } = evaluate(twoMetricRule(), [serie('cpu', 90), serie('mem', 10)]);
    expect(rule.getMetricRule(1)!.highestLevel).toBe(2);
    expect(rule.getMetricRule(2)!.highestLevel).toBe(0);
    expect(styles.srv.fillColor).toBe(RED);
    // the text mapping uses metric 2 only, with its unit and decimals
    expect(labels.lbl).toBe('10%');
    // the event of metric 1 (level 2)
    expect(styles.srv.blink).toBe(500);
    expect(rule.getSummary().level).toBe(2);
  });

  test('the other metric can be the critical one', () => {
    const { styles, labels, rule } = evaluate(twoMetricRule(), [serie('cpu', 10), serie('mem', 95)]);
    expect(styles.srv.fillColor).toBe(RED);
    expect(labels.lbl).toBe('95%');
    // event of metric 1 only, which is ok
    expect(styles.srv.blink ?? null).toBeNull();
    expect(rule.getSummary().formattedValue).toBe('95%');
  });

  test('all ok', () => {
    const { styles } = evaluate(twoMetricRule(), [serie('cpu', 10), serie('mem', 10)]);
    expect(styles.srv.fillColor).toBe(GREEN);
  });

  test('a disabled metric is not evaluated', () => {
    const d = twoMetricRule();
    d.metrics[0].disabled = true;
    const { styles, labels } = evaluate(d, [serie('cpu', 10), serie('mem', 95)]);
    expect(styles.srv.fillColor).toBe(GREEN);
    expect(labels.lbl).toBe('label');
  });

  test('tooltip with the metrics that enable it', () => {
    const { cells, sh } = evaluate(twoMetricRule({ tooltip: true }), [serie('cpu', 90), serie('mem', 10)]);
    const state = sh.getState('srv')!;
    expect(state.tooltipState.tooltipHandler!.metrics.size).toBe(2);
    expect(cells.srv.GF_tooltipHandler).toBeTruthy();
  });

  test('hidden rule hides all its metrics', () => {
    const { styles } = evaluate(twoMetricRule({ hidden: true }), [serie('cpu', 90), serie('mem', 95)]);
    expect(styles.srv.fillColor ?? null).toBeNull();
  });
});

describe('Color events (1.8.3)', () => {
  const colorRule = (extra: any = {}) =>
    normalizeRuleData({
      alias: 'srv01',
      pattern: 'cpu',
      thresholds: [50, 80],
      ...HIGH_BAD,
      eventData: [
        { pattern: 'srv', style: 'fillColor', eventOn: 2, value: '#00ff00' },
        { pattern: 'lbl', style: 'fontColor', eventOn: -1, value: 'rgba(1, 2, 3, 0.5)' },
        { pattern: 'srv', style: 'strokeColor', eventOn: 2, value: '${_color}' },
      ],
      ...extra,
    });

  test('the color of the event is applied at its level, the value can be a variable', () => {
    const { styles } = evaluate(colorRule(), [serie('cpu', 90)]);
    expect(styles.srv.fillColor).toBe('#00ff00');
    expect(styles.lbl.fontColor).toBe('rgba(1, 2, 3, 0.5)');
    expect(styles.srv.strokeColor).toBe(RED);
  });

  test('other levels: not applied (All applies always)', () => {
    const { styles } = evaluate(colorRule(), [serie('cpu', 10)]);
    expect(styles.srv.fillColor ?? null).toBeNull();
    expect(styles.srv.strokeColor ?? null).toBeNull();
    expect(styles.lbl.fontColor).toBe('rgba(1, 2, 3, 0.5)');
  });

  test('original color restored when the level changes', () => {
    const g = fakeGraph();
    g.styles.srv.fillColor = '#dae8fc';
    const mh = new MetricHandler();
    const sh = new StateHandler(g.xgraph);
    const rule = new Rule(colorRule());
    mh.initData([serie('cpu', 90)]);
    sh.setStates([rule], mh.getMetrics());
    sh.applyStates();
    expect(g.styles.srv.fillColor).toBe('#00ff00');
    mh.initData([serie('cpu', 10)]);
    sh.setStates([rule], mh.getMetrics());
    sh.applyStates();
    expect(g.styles.srv.fillColor).toBe('#dae8fc');
  });

  test('with a color mapping on the same shape: same state, the event wins at its level', () => {
    const r = colorRule({ shapeData: [{ pattern: 'srv', style: 'fillColor', colorOn: 'a' }] });
    expect(evaluate(r, [serie('cpu', 90)]).styles.srv.fillColor).toBe('#00ff00');
    expect(evaluate(r, [serie('cpu', 10)]).styles.srv.fillColor).toBe(GREEN);
  });
});

describe('Audit 12', () => {
  test('m1: the statistics ignore the shared crosshair', () => {
    const hover = new HoverState();
    const mh = new MetricHandler(hover);
    mh.initData([
      toDataFrame({
        refId: 'A',
        name: 'cpu',
        fields: [
          { name: 'time', type: FieldType.time, values: [1000, 2000, 3000] },
          { name: 'cpu', type: FieldType.number, values: [20, 60, 90] },
        ],
      }),
      toDataFrame({
        refId: 'T',
        fields: [
          { name: 'Time', type: FieldType.time, values: [1000, 2000] },
          { name: 'name', type: FieldType.string, values: ['a', 'b'] },
          { name: 'v', type: FieldType.number, values: [10, 30] },
        ],
      }),
    ]);
    hover.set(2000);
    const serieMetric = mh.getMetrics('serie').find((m) => m.getName() === 'cpu')!;
    expect(serieMetric.getValue('avg')).toBe(60);
    expect(serieMetric.getStat('max')).toBe(90);
    expect(serieMetric.getStat('avg')).toBeCloseTo(56.67, 1);
    const table = mh.getMetrics('table')[0];
    hover.set(1000);
    expect(table.getValue('max', 'v')).toBe(10);
    expect(table.getStat('max', 'v')).toBe(30);
    expect(table.getStat('avg', 'v')).toBe(20);
    expect(table.getStat('avg', 'missing')).toBeNull();
  });

  test('m3: changing the action of an event keeps variables and colors', () => {
    expect(eventStylePatch({ style: 'fillColor', value: '${_color}' }, 'strokeColor')).toEqual({ style: 'strokeColor' });
    expect(eventStylePatch({ style: 'blink', value: '${_color}' }, 'fillColor')).toEqual({ style: 'fillColor' });
    expect(eventStylePatch({ style: 'fillColor', value: '#00ff00' }, 'fontColor')).toEqual({ style: 'fontColor' });
    expect(eventStylePatch({ style: 'fillColor', value: '1 > 0 ? "red" : "blue"' }, 'fontColor')).toEqual({ style: 'fontColor' });
    expect(eventStylePatch({ style: 'blink', value: '500' }, 'fillColor')).toEqual({ style: 'fillColor', value: DEFAULT_EVENT_COLOR });
    expect(eventStylePatch({ style: 'fillColor', value: '' }, 'strokeColor')).toEqual({ style: 'strokeColor', value: DEFAULT_EVENT_COLOR });
    expect(eventStylePatch({ style: 'fillColor', value: '#00ff00' }, 'blink')).toEqual({ style: 'blink' });
  });

  test('m7: an invalid color of an event is not applied and the original color comes back', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const g = fakeGraph();
    g.styles.srv.fillColor = '#dae8fc';
    const mh = new MetricHandler();
    const sh = new StateHandler(g.xgraph);
    const rule = new Rule(
      normalizeRuleData({
        pattern: 'cpu',
        thresholds: [50, 80],
        ...HIGH_BAD,
        eventData: [{ pattern: 'srv', style: 'fillColor', eventOn: -1, value: '${_value} > 80 ? "#00ff00" : "not a color"' }],
      })
    );
    const run = (v: number) => {
      mh.initData([serie('cpu', v)]);
      sh.setStates([rule], mh.getMetrics());
      sh.applyStates();
      return g.styles.srv.fillColor;
    };
    expect(run(10)).toBe('#dae8fc');
    expect(run(90)).toBe('#00ff00');
    expect(run(10)).toBe('#dae8fc');
    warn.mockRestore();
  });
});
