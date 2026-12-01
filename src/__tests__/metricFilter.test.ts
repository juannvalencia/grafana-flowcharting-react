import { describeFilter, filterMetrics } from '../editors/metricFilter';
import { utils } from '../core/globals';

const options = [
  { value: 'CPU Usage for all process', description: 'host: HOST02' },
  { value: 'CPU Usage for all process', description: 'host: HOST01' },
  { value: 'system.cpu.load', description: 'host: SRV1' },
  { value: 'Memory used', description: 'host: SRV1' },
  { value: 'cpu_srv1' },
];
const values = (r: ReturnType<typeof filterMetrics>) => r.items.map((i) => i.value);

describe('Apply to metrics live filter', () => {
  it('empty text or list button: every series', () => {
    expect(filterMetrics(options, '').items).toHaveLength(5);
    const r = filterMetrics(options, '/^CPU/', true);
    expect(r.mode).toBe('all');
    expect(r.items).toHaveLength(5);
    expect(r.ruleCount).toBe(2);
  });

  it('plain text: contains (case insensitive, labels too), exact name marked', () => {
    let r = filterMetrics(options, 'cpu');
    expect(r.mode).toBe('text');
    expect(values(r)).toEqual(['CPU Usage for all process', 'CPU Usage for all process', 'system.cpu.load', 'cpu_srv1']);
    expect(r.ruleCount).toBe(0);
    r = filterMetrics(options, 'srv1');
    expect(values(r)).toEqual(['system.cpu.load', 'Memory used', 'cpu_srv1']);
    r = filterMetrics(options, 'cpu_srv1');
    expect(r.ruleCount).toBe(1);
    expect(r.items[0]).toMatchObject({ value: 'cpu_srv1', ruleMatch: true });
  });

  it('closed /regex/: exactly the series of the rule (utils.matchString)', () => {
    for (const p of ['/cpu/i', '/^CPU/', '/load$/', '/x/', '/c/g']) {
      const r = filterMetrics(options, p);
      expect(r.mode).toBe('regex');
      expect(values(r)).toEqual(options.filter((o) => utils.matchString(o.value, p)).map((o) => o.value));
      expect(r.items.every((i) => i.ruleMatch)).toBe(true);
    }
  });

  it('g flag does not skip matches (stateful test)', () => {
    expect(filterMetrics(options, '/CPU/g').ruleCount).toBe(2);
  });

  it('regex being written (not closed): preview of its body', () => {
    let r = filterMetrics(options, '/');
    expect(r.mode).toBe('open');
    expect(r.items).toHaveLength(5);
    r = filterMetrics(options, '/^CPU');
    expect(r.mode).toBe('open');
    expect(values(r)).toEqual(['CPU Usage for all process', 'CPU Usage for all process']);
    expect(r.ruleCount).toBe(0);
    r = filterMetrics(options, '/(cpu');
    expect(r.error).toBeTruthy();
    expect(describeFilter(r, '/(cpu')).toContain('not closed');
  });

  it('regex characters without slashes: whole name for the rule, partial ones as candidates', () => {
    let r = filterMetrics(options, 'CPU.*');
    expect(r.mode).toBe('anchored');
    expect(r.ruleCount).toBe(2);
    r = filterMetrics(options, 'system.cpu');
    expect(r.ruleCount).toBe(0);
    expect(values(r)).toEqual(['system.cpu.load']);
    r = filterMetrics(options, 'system.cpu.load');
    expect(r.ruleCount).toBe(1);
    // invalid while typing: searched as text, error reported
    r = filterMetrics(options, 'cpu (srv');
    expect(r.error).toBeTruthy();
    expect(r.items).toHaveLength(0);
  });

  it('rule matches are listed first', () => {
    const list = [{ value: 'ab' }, { value: 'a' }, { value: 'abc' }];
    expect(values(filterMetrics(list, 'a'))).toEqual(['a', 'ab', 'abc']);
  });

  it('summary text for each mode', () => {
    expect(describeFilter(filterMetrics(options, ''), '')).toContain('5 series');
    expect(describeFilter(filterMetrics(options, '/cpu/i'), '/cpu/i')).toBe('Regex: the rule applies to 4 of 5 series.');
  });
});
