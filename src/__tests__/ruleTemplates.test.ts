import { createRuleFromTemplate, matchHostsToCells, plainText, findHostForText, appendRule } from '../editors/ruleOps';
import { getDefaultRuleData } from '../core/rules';
import { utils } from '../core/globals';

describe('rule templates', () => {
  it('empty matches the default added rule', () => {
    const r = createRuleFromTemplate('empty');
    expect(r.pattern).toBe('/.*/');
    expect(r.reduce).toBe(false);
    expect(r.shapeData).toEqual([]);
  });

  it('status colors the fill of the shape, escaped and anchored', () => {
    const r = createRuleFromTemplate('status', { shapePattern: 'a.b(1)', host: ' srv1 ' });
    expect(r.shapeData).toHaveLength(1);
    expect(r.shapeData[0]).toMatchObject({ style: 'fillColor', colorOn: 'a', pattern: '/^a\\.b\\(1\\)$/' });
    expect(r.host).toBe('srv1');
    expect(r.alias).toBe('srv1');
    expect(utils.matchString('a.b(1)', r.shapeData[0].pattern, r.shapeRegEx)).toBe(true);
    expect(utils.matchString('aXb(1)', r.shapeData[0].pattern, r.shapeRegEx)).toBe(false);
    expect(utils.matchString('a.b(1)x', r.shapeData[0].pattern, r.shapeRegEx)).toBe(false);
  });

  it('value replaces the text with the formatted value', () => {
    const r = createRuleFromTemplate('value', { shapePattern: 'n1', shapeProp: 'value' });
    expect(r.textProp).toBe('value');
    expect(r.textData[0]).toMatchObject({ textReplace: 'content', textOn: 'wmd', pattern: '/^n1$/' });
  });

  it('flow animates the edge and colors its stroke', () => {
    const r = createRuleFromTemplate('flow', { shapePattern: 'e/1', metricPattern: 'm' });
    expect(r.pattern).toBe('m');
    expect(r.shapeData[0].style).toBe('strokeColor');
    expect(r.eventData[0].style).toBe('class_mxEdgeFlow');
    expect(r.eventData[0].value).toContain('${_value}');
    expect(r.eventData[0].pattern).toBe('e/1'); // event mappings are exact (no regex)
  });

  it('does not alter the default model keys', () => {
    const keys = Object.keys(getDefaultRuleData()).sort();
    (['empty', 'status', 'value', 'flow'] as const).forEach((k) => {
      expect(Object.keys(createRuleFromTemplate(k)).sort()).toEqual(keys);
    });
  });

  it('appendRule renumbers', () => {
    const list = appendRule(appendRule([], createRuleFromTemplate('empty')), createRuleFromTemplate('status'));
    expect(list.map((r) => r.order)).toEqual([1, 2]);
  });
});

describe('host matching', () => {
  const cells = [
    { id: 'c1', text: '<b>Server-A</b>' },
    { id: 'srv-b', text: '' },
    { id: 'c3', text: 'Other' },
  ];
  it('strips html', () => {
    expect(plainText('<div>a&nbsp;&amp; b</div>')).toBe('a & b');
    expect(findHostForText(['SERVER-a'], ' <i>server-A</i> ')).toBe('SERVER-a');
    expect(findHostForText(['x'], '')).toBeUndefined();
  });
  it('matches by text or id, skipping hosts with a rule', () => {
    const existing = [{ ...getDefaultRuleData(), host: 'other' }];
    const m = matchHostsToCells([' server-a ', 'SRV-B', 'Other', 'nothing'], cells, existing);
    expect(m.map((x) => [x.host, x.cellId])).toEqual([
      [' server-a ', 'c1'],
      ['SRV-B', 'srv-b'],
    ]);
  });
  it('none matched', () => {
    expect(matchHostsToCells(['z'], cells, [])).toEqual([]);
  });
});
