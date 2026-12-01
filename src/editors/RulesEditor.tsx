import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2, StandardEditorProps } from '@grafana/data';
import { Button, ButtonGroup, ColorPicker, Dropdown, Icon, IconButton, InlineSwitch, Menu, Tooltip, UnitPicker, useStyles2 } from '@grafana/ui';
import type {
  FlowchartingOptions,
  TEventMapData,
  TIRuleData,
  TIRulesHandlerData,
  TlinkMapData,
  TPropertieKey,
  TRangeMapData,
  TShapeMapData,
  TTextMapData,
  TValueMapData,
} from '../types';
import { CONSTANTS, GFVariables, utils } from '../core/globals';
import {
  getDefaultEventData,
  getDefaultLinkData,
  getDefaultRangeData,
  getDefaultShapeData,
  getDefaultTextData,
  getDefaultValueData,
  getRuleMetricView,
  normalizeRulesHandlerData,
} from '../core/rules';
import type { CellFocus, FlowchartingController } from '../core/controller';
import { useShapeNames } from '../core/shapes';
import { t, useLang } from '../i18n';
import { getCommonStyles, MetricPatternInput, Picker, Row, SectionTitle, SuggestInput, useController } from './common';
import {
  addColor,
  addMetric,
  addRule,
  appendRule,
  cloneRule,
  createRuleFromTemplate,
  findHostForText,
  duplicateMetric,
  eventStylePatch,
  invertRule,
  isColorEvent,
  levelOfRow,
  looksLikeColor,
  matchHostsToCells,
  moveMetric,
  moveRule,
  removeColor,
  removeMetric,
  removeRule,
  updateMetric,
  type RuleTemplateKind,
  type RuleTemplateOptions,
} from './ruleOps';

type Props = StandardEditorProps<TIRulesHandlerData, any, FlowchartingOptions>;

const getStyles = (theme: GrafanaTheme2) => ({
  rule: css({
    border: `1px solid ${theme.colors.border.medium}`,
    borderRadius: theme.shape.radius.default,
    marginBottom: theme.spacing(1),
    background: theme.colors.background.secondary,
  }),
  ruleHidden: css({
    opacity: 0.6,
  }),
  metric: css({
    border: `1px solid ${theme.colors.border.weak}`,
    borderRadius: theme.shape.radius.default,
    marginBottom: theme.spacing(0.5),
    background: theme.colors.background.primary,
  }),
  metricCount: css({
    fontWeight: theme.typography.fontWeightRegular,
    color: theme.colors.text.secondary,
  }),
  header: css({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(0.5),
    padding: theme.spacing(0.5),
    cursor: 'pointer',
    '&:hover': { background: theme.colors.action.hover },
  }),
  title: css({
    flex: 1,
    fontWeight: theme.typography.fontWeightMedium,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  }),
  stats: css({
    display: 'flex',
    flexWrap: 'wrap',
    gap: theme.spacing(1),
    padding: theme.spacing(0, 1, 0.5, 1),
    fontSize: theme.typography.bodySmall.fontSize,
    color: theme.colors.text.secondary,
  }),
  diagWarn: css({ color: theme.colors.warning.text }),
  body: css({
    padding: theme.spacing(0.5, 1, 1, 1),
    borderTop: `1px solid ${theme.colors.border.weak}`,
  }),
  thresholdRow: css({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(0.5),
    marginBottom: theme.spacing(0.5),
  }),
  level: css({
    width: 28,
    textAlign: 'center',
    fontSize: theme.typography.bodySmall.fontSize,
    color: theme.colors.text.secondary,
  }),
});

export const RulesEditor: React.FC<Props> = ({ value, onChange, context }) => {
  useLang();
  const controller = useController(context);
  const common = useStyles2(getCommonStyles);
  const shapeNames = useShapeNames();
  const rules = useMemo(() => normalizeRulesHandlerData(value).rulesData, [value]);
  // Latest value/onChange: callbacks that arrive later (pick a shape in the graph) must not
  // write back an old snapshot of the options (Grafana merges the whole rulesData array).
  const latest = useRef({ value, onChange });
  useLayoutEffect(() => {
    latest.current = { value, onChange };
  });
  // stable React keys (the expanded state must follow the rule when rules move)
  const [keys, setKeys] = useState<string[]>(() => rules.map(() => utils.uniqueID()));
  let renderKeys = keys;
  if (keys.length !== rules.length) {
    // rules changed outside of this editor (undo, JSON edit...)
    renderKeys = keys.slice(0, rules.length);
    while (renderKeys.length < rules.length) {
      renderKeys.push(utils.uniqueID());
    }
    setKeys(renderKeys);
  }
  const newKey = () => utils.uniqueID();
  const mutate = (fn: (rules: TIRuleData[]) => TIRuleData[], keysFn?: (keys: string[]) => string[]) => {
    const current = normalizeRulesHandlerData(latest.current.value).rulesData;
    if (keysFn) {
      // rules added/removed/moved: a pending "select in graph" would target the wrong rule
      controller?.cancelMapping();
      setKeys((k) => keysFn([...k]));
    }
    latest.current.onChange({ rulesData: fn(current) });
  };
  const updateRule = (index: number, upd: RuleUpdate) =>
    mutate((list) => list.map((r, i) => (i === index ? (typeof upd === 'function' ? upd(r) : upd) : r)));

  // shape clicked in the diagram: its rules are opened (the clicks made before the editor was shown are not replayed)
  const [focus, setFocus] = useState<CellFocus | null>(null);
  useEffect(() => controller?.onCellFocus(setFocus), [controller]);
  const focusRules = focus && controller ? controller.getRulesForCell(focus.cellId) : [];
  const hosts = controller?.getSerieHosts() ?? [];
  const [generated, setGenerated] = useState<number | null>(null);

  const addTemplateRules = (list: TIRuleData[]) => {
    if (list.length === 0) {
      return;
    }
    mutate(
      (current) => list.reduce((acc, r) => appendRule(acc, r), current),
      (keys) => [...keys, ...list.map(() => newKey())]
    );
  };
  const createRuleForShape = () => {
    if (!focus) {
      return;
    }
    const text = controller?.getCellProp('value', focus.cellId) ?? '';
    const host = findHostForText(hosts, text);
    const opts: RuleTemplateOptions = { shapePattern: focus.cellId, shapeProp: 'id', host };
    addTemplateRules([createRuleFromTemplate('status', opts)]);
  };
  const generateHostRules = () => {
    const current = normalizeRulesHandlerData(latest.current.value).rulesData;
    const matches = matchHostsToCells(hosts, controller?.getCells() ?? [], current);
    addTemplateRules(
      matches.map((m) => createRuleFromTemplate('status', { shapePattern: m.shapePattern, shapeProp: m.prop, host: m.host }))
    );
    setGenerated(matches.length);
  };

  return (
    <div data-testid="fc-rules-editor">
      {!controller && (
        <div className={common.muted}>
          {t('The diagram is loading; shape and metric suggestions will be available when it is displayed.')}
        </div>
      )}
      {focus && (
        <div className={common.hint} data-testid="fc-focus-notice">
          {focusRules.length > 0
            ? t('Shape [{id}]: rules {rules}', { id: focus.cellId, rules: focusRules.map((i) => `${i + 1} (${rules[i]?.alias ?? ''})`).join(', ') })
            : t('Shape [{id}]: no rule applies to it', { id: focus.cellId })}{' '}
          <Button size="sm" variant="secondary" icon="plus" onClick={createRuleForShape} data-testid="fc-create-rule-for-shape">
            {t('Create rule for this shape')}
          </Button>
        </div>
      )}
      {rules.map((rule, index) => (
        <RuleCard
          key={renderKeys[index]}
          index={index}
          count={rules.length}
          rule={rule}
          controller={controller}
          focus={focus}
          focusMatch={focusRules.includes(index)}
          focusAny={focusRules.length > 0}
          onChange={(r) => updateRule(index, r)}
          onRemove={() =>
            mutate(
              (list) => removeRule(list, index),
              (keys) => keys.filter((_, i) => i !== index)
            )
          }
          onClone={() =>
            mutate(
              (list) => cloneRule(list, index),
              (keys) => {
                keys.splice(index, 0, newKey());
                return keys;
              }
            )
          }
          onMove={(up) =>
            mutate(
              (list) => moveRule(list, index, up),
              (keys) => {
                const target = up ? index - 1 : index + 1;
                if (target >= 0 && target < keys.length) {
                  [keys[index], keys[target]] = [keys[target], keys[index]];
                }
                return keys;
              }
            )
          }
          shapeNames={shapeNames}
        />
      ))}
      <ButtonGroup>
        <Button
          icon="plus"
          variant="secondary"
          onClick={() =>
            mutate(
              (list) => addRule(list, '/.*/'),
              (keys) => [...keys, newKey()]
            )
          }
          data-testid="fc-add-rule"
        >
          {t('Add Rule')}
        </Button>
        <Dropdown
          placement="bottom-start"
          overlay={
            <Menu>
              {(['status', 'value', 'flow'] as RuleTemplateKind[]).map((kind) => (
                <Menu.Item
                  key={kind}
                  label={templateLabel(kind)}
                  testId={`fc-add-rule-${kind}`}
                  onClick={() => addTemplateRules([createRuleFromTemplate(kind)])}
                />
              ))}
            </Menu>
          }
        >
          <Button variant="secondary" icon="angle-down" aria-label="Rule templates" tooltip={t('Add a rule from a template')} />
        </Dropdown>
      </ButtonGroup>
      {hosts.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <Button
            icon="sync"
            variant="secondary"
            size="sm"
            onClick={generateHostRules}
            data-testid="fc-generate-host-rules"
            tooltip={t('One status rule for each host that has a shape with its name and no rule yet')}
          >
            {t('Generate rules from hosts')}
          </Button>
          {generated !== null && (
            <div className={common.hint} data-testid="fc-generate-host-result">
              {generated > 0 ? t('{n} rules created', { n: generated }) : t('No host matches the text or id of a shape')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

function templateLabel(kind: RuleTemplateKind): string {
  switch (kind) {
    case 'status':
      return t('Status: color of the shape by thresholds');
    case 'value':
      return t('Value: text replaced by the value');
    case 'flow':
      return t('Flow: animated traffic on an edge');
    default:
      return t('Add Rule');
  }
}

type RuleUpdate = TIRuleData | ((rule: TIRuleData) => TIRuleData);

interface RuleCardProps {
  index: number;
  count: number;
  rule: TIRuleData;
  controller: FlowchartingController | undefined;
  /** shape clicked in the diagram, and whether this rule (or any rule) applies to it */
  focus: CellFocus | null;
  focusMatch: boolean;
  focusAny: boolean;
  onChange: (rule: RuleUpdate) => void;
  onRemove: () => void;
  onClone: () => void;
  onMove: (up: boolean) => void;
  shapeNames: string[];
}

const RuleCard: React.FC<RuleCardProps> = ({
  index,
  count,
  rule,
  controller,
  focus,
  focusMatch,
  focusAny,
  onChange,
  onRemove,
  onClone,
  onMove,
  shapeNames,
}) => {
  const styles = useStyles2(getStyles);
  const common = useStyles2(getCommonStyles);
  const [expanded, setExpanded] = useState(rule.reduce === false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  // click on a shape: open the rules that apply to it, close the others (when there is any),
  // and scroll to the mapping that matches the shape
  const cardRef = useRef<HTMLDivElement>(null);
  const focusSeq = focus?.seq;
  const [seenSeq, setSeenSeq] = useState(focusSeq);
  const [scrollSeq, setScrollSeq] = useState<number | undefined>(undefined);
  // only a new click reacts (rules changing while a shape is selected must not reopen anything)
  if (focusSeq !== seenSeq) {
    setSeenSeq(focusSeq);
    if (focusSeq !== undefined) {
      if (focusMatch) {
        setExpanded(true);
        setScrollSeq(focusSeq);
      } else if (focusAny) {
        setExpanded(false);
      }
    }
  }
  const scrolledSeq = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (scrollSeq !== undefined && expanded && scrolledSeq.current !== scrollSeq) {
      scrolledSeq.current = scrollSeq;
      const card = cardRef.current;
      const target = card?.querySelector<HTMLElement>('[data-fc-focus="true"]') ?? card;
      target?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [scrollSeq, expanded]);
  const runtime = controller?.getRule(index);
  const summary = runtime?.getSummary();
  const diag = runtime ? { n: runtime.states?.size ?? 0, level: summary ? String(summary.level) : '-' } : null;
  const set = (patch: Partial<TIRuleData>) => onChange({ ...rule, ...patch });
  const metricCount = (rule.metrics?.length ?? 0) + 1;
  const views = useMemo(() => Array.from({ length: metricCount }, (_, i) => getRuleMetricView(rule, i + 1)), [rule, metricCount]);
  // stable keys of the metric cards (the expanded state follows a metric when it moves)
  const [metricKeys, setMetricKeys] = useState<string[]>(() => views.map(() => utils.uniqueID()));
  const [openMetrics, setOpenMetrics] = useState<Set<string>>(() => new Set(metricKeys.slice(0, 1)));
  let renderMetricKeys = metricKeys;
  if (metricKeys.length !== metricCount) {
    renderMetricKeys = metricKeys.slice(0, metricCount);
    while (renderMetricKeys.length < metricCount) {
      renderMetricKeys.push(utils.uniqueID());
    }
    setMetricKeys(renderMetricKeys);
  }
  const changeMetrics = (fn: (r: TIRuleData) => TIRuleData, keysFn: (keys: string[]) => string[], open?: (keys: string[]) => string | undefined) => {
    // mappings may change of metric: a pending "select in graph" is cancelled
    controller?.cancelMapping();
    const nextKeys = keysFn([...renderMetricKeys]);
    setMetricKeys(nextKeys);
    const opened = open?.(nextKeys);
    if (opened) {
      setOpenMetrics((s) => new Set([...s, opened]));
    }
    onChange(fn);
  };
  const metricOptions = [
    { text: t('All metrics'), value: 0 },
    ...views.map((v, i) => ({ text: `${i + 1}: ${metricLabel(v)}`, value: i + 1 })),
  ];
  const levelCount = (metric: number) =>
    metric > 0 && views[metric - 1] ? views[metric - 1].colors.length : Math.max(...views.map((v) => v.colors.length));
  const metricField = (item: { metric: number }, update: (patch: any) => void) =>
    metricCount > 1 ? (
      <Picker aria-label="Metric" raw value={Number(item.metric) || 0} options={metricOptions} onChange={(metric) => update({ metric })} width={24} />
    ) : null;

  return (
    <div
      ref={cardRef}
      className={cx(styles.rule, rule.hidden && styles.ruleHidden)}
      data-testid={`fc-rule-${index}`}
      data-fc-focus={focusMatch ? 'true' : undefined}
      onMouseEnter={() => controller?.highlightRule(index)}
      onMouseLeave={() => controller?.unhighlightRule(index)}
    >
      <div className={styles.header} onClick={() => setExpanded(!expanded)}>
        <IconButton name={expanded ? 'angle-down' : 'angle-right'} aria-label="Expand rule" size="md" />
        <span className={styles.title} title={t('{order} : Rule [{alias}]', { order: rule.order, alias: rule.alias })}>
          {t('{order} : Rule [{alias}]', { order: rule.order, alias: rule.alias })}
          {metricCount > 1 && <span className={styles.metricCount}> · {t('{n} metrics', { n: metricCount })}</span>}
        </span>
        <span onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 2 }}>
          {confirmRemove ? (
            <>
              <Button size="sm" variant="destructive" onClick={() => { setConfirmRemove(false); onRemove(); }}>
                {t('Delete')}
              </Button>
              <IconButton name="times" aria-label="Cancel" tooltip={t('Cancel')} onClick={() => setConfirmRemove(false)} />
            </>
          ) : (
            <IconButton name="trash-alt" aria-label="Remove rule" tooltip={t('Remove rule')} onClick={() => setConfirmRemove(true)} />
          )}
          <IconButton name="copy" aria-label="Clone this rule" tooltip={t('Clone this rule')} onClick={onClone} />
          <IconButton
            name={rule.hidden ? 'eye-slash' : 'eye'}
            aria-label={rule.hidden ? 'Show/enable this rule' : 'Hide/disable this rule'}
            tooltip={rule.hidden ? t('Show/enable this rule') : t('Hide/disable this rule')}
            onClick={() => set({ hidden: !rule.hidden })}
          />
          <IconButton name="arrow-up" aria-label="Move up" tooltip={t('Move up')} disabled={index === 0} onClick={() => onMove(true)} />
          <IconButton name="arrow-down" aria-label="Move down" tooltip={t('Move down')} disabled={index === count - 1} onClick={() => onMove(false)} />
        </span>
      </div>
      {diag && (
        <div className={styles.stats} style={{ paddingBottom: 0 }}>
          <span
            data-testid={`fc-rule-diag-${index}`}
            title={diag.n === 0 ? t('No shape matches the shape patterns of this rule') : undefined}
            className={diag.n === 0 ? styles.diagWarn : undefined}
          >
            {diag.n === 0 ? <Icon name="exclamation-triangle" size="sm" /> : null}{' '}
            {diag.n === 1
              ? t('{n} shape · level {level}', { n: diag.n, level: diag.level })
              : t('{n} shapes · level {level}', { n: diag.n, level: diag.level })}
          </span>
        </div>
      )}
      {summary && (
        <div className={styles.stats} title={metricCount > 1 ? t('Metric with the highest level') : undefined}>
          <span>{t('Level')}: [{summary.level}]</span>
          <span title={t('Raw value')}>{t('Raw')}: [{String(summary.value ?? '')}]</span>
          <span>{t('Formatted')}: [{summary.formattedValue}]</span>
          <span>
            {t('Color')}: <span className={common.swatch} style={{ backgroundColor: summary.color || 'transparent' }} title={summary.color} />
          </span>
          <span>{t('Time')}: [{summary.time}]</span>
        </div>
      )}
      {expanded && (
        <div className={styles.body}>
          {/* OPTIONS */}
          <SectionTitle title="Options" />
          <Row label="Rule name">
            <SuggestInput aria-label="Rule name" value={rule.alias} onCommit={(alias) => set({ alias })} placeholder="Name of this rule" />
          </Row>

          {/* METRICS */}
          {metricCount === 1 ? (
            <MetricBody
              view={views[0]}
              n={1}
              ruleIndex={index}
              alias={rule.alias}
              controller={controller}
              onChange={(upd) => onChange((r) => updateMetric(r, 1, upd(getRuleMetricView(r, 1))))}
            />
          ) : (
            <div data-testid="fc-metrics">
              <SectionTitle title={t('Metrics ({n})', { n: metricCount })} />
              <div className={common.hint}>
                {t('Each metric is evaluated on the shapes of this rule with its own settings; the highest level wins. Each mapping below applies to all the metrics or to one.')}
              </div>
              {views.map((view, i) => {
                const n = i + 1;
                const key = renderMetricKeys[i];
                const open = openMetrics.has(key);
                const mr = runtime?.getMetricRule(n);
                return (
                  <div key={key} className={cx(styles.metric, view.disabled && styles.ruleHidden)} data-testid={`fc-metric-${n}`}>
                    <div
                      className={styles.header}
                      onClick={() =>
                        setOpenMetrics((s) => {
                          const next = new Set(s);
                          if (next.has(key)) {
                            next.delete(key);
                          } else {
                            next.add(key);
                          }
                          return next;
                        })
                      }
                    >
                      <IconButton name={open ? 'angle-down' : 'angle-right'} aria-label="Expand metric" size="sm" />
                      <span className={styles.title} title={metricLabel(view)}>
                        {t('Metric {n}: {label}', { n, label: metricLabel(view) })}
                      </span>
                      <span onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 2 }}>
                        <IconButton
                          name="trash-alt"
                          aria-label="Remove metric"
                          tooltip={t('Remove metric (its mappings apply then to all metrics)')}
                          onClick={() =>
                            changeMetrics(
                              (r) => removeMetric(r, n),
                              (k) => k.filter((_, j) => j !== i)
                            )
                          }
                        />
                        <IconButton
                          name="copy"
                          aria-label="Duplicate metric"
                          tooltip={t('Duplicate metric')}
                          onClick={() =>
                            changeMetrics(
                              (r) => duplicateMetric(r, n),
                              (k) => {
                                k.splice(n, 0, utils.uniqueID());
                                return k;
                              },
                              (k) => k[n]
                            )
                          }
                        />
                        <IconButton
                          name={view.disabled ? 'eye-slash' : 'eye'}
                          aria-label={view.disabled ? 'Enable this metric' : 'Disable this metric'}
                          tooltip={view.disabled ? t('Enable this metric') : t('Disable this metric')}
                          onClick={() => onChange((r) => updateMetric(r, n, { ...getRuleMetricView(r, n), disabled: !view.disabled }))}
                        />
                        <IconButton
                          name="arrow-up"
                          aria-label="Move metric up"
                          tooltip={t('Move metric up')}
                          disabled={n === 1}
                          onClick={() =>
                            changeMetrics(
                              (r) => moveMetric(r, n, true),
                              (k) => {
                                [k[i - 1], k[i]] = [k[i], k[i - 1]];
                                return k;
                              }
                            )
                          }
                        />
                        <IconButton
                          name="arrow-down"
                          aria-label="Move metric down"
                          tooltip={t('Move metric down')}
                          disabled={n === metricCount}
                          onClick={() =>
                            changeMetrics(
                              (r) => moveMetric(r, n, false),
                              (k) => {
                                [k[i + 1], k[i]] = [k[i], k[i + 1]];
                                return k;
                              }
                            )
                          }
                        />
                      </span>
                    </div>
                    {mr && (
                      <div className={styles.stats}>
                        <span>{t('Level')}: [{mr.highestLevel}]</span>
                        <span title={t('Raw value')}>{t('Raw')}: [{String(mr.highestValue ?? '')}]</span>
                        <span>{t('Formatted')}: [{mr.highestFormattedValue}]</span>
                        <span>
                          {t('Color')}: <span className={common.swatch} style={{ backgroundColor: mr.highestColor || 'transparent' }} title={mr.highestColor} />
                        </span>
                      </div>
                    )}
                    {open && (
                      <div className={styles.body}>
                        <MetricBody
                          view={view}
                          n={n}
                          ruleIndex={index}
                          alias={rule.alias}
                          controller={controller}
                          onChange={(upd) => onChange((r) => updateMetric(r, n, upd(getRuleMetricView(r, n))))}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <div className={common.row}>
            <Button
              size="sm"
              variant="secondary"
              icon="plus"
              data-testid="fc-add-metric"
              tooltip={t('Add another metric to this rule: own host, aggregation, unit, thresholds, tooltip, graph and value mappings')}
              onClick={() =>
                changeMetrics(
                  (r) => addMetric(r),
                  (k) => [...k, utils.uniqueID()],
                  (k) => k[k.length - 1]
                )
              }
            >
              {t('Add metric')}
            </Button>
          </div>

          {/* MAPPINGS (shared by the metrics of the rule) */}
          <MappingSection<TShapeMapData>
            title="Color/Tooltip Mappings"
            info="Shapes whose color follows the level of the metric (fill, border, text...). The same shapes show the tooltip and the state icon of the rule. The state selector chooses when the color is applied."
            focusSeq={focusMatch ? focus?.seq : undefined}
            controller={controller}
            ruleIndex={index}
            focusCellId={focusMatch ? focus?.cellId : undefined}
            prop={rule.shapeProp}
            regex={rule.shapeRegEx}
            items={rule.shapeData}
            onPropChange={(shapeProp) => set({ shapeProp })}
            onRegexChange={(shapeRegEx) => set({ shapeRegEx })}
            onItemsChange={(shapeData) => set({ shapeData })}
            onPickPattern={(i, v) => onChange((r) => ({ ...r, shapeData: r.shapeData.map((m, j) => (j === i ? { ...m, pattern: v } : m)) }))}
            newItem={getDefaultShapeData}
            testId="shape"
            renderFields={(item, update) => (
              <>
                {metricField(item, update)}
                <Picker aria-label="When" value={item.colorOn} options={CONSTANTS.COLOR_APPLYON as any} onChange={(colorOn: any) => update({ colorOn })} width={18} />
                <Picker aria-label="How" value={item.style} options={CONSTANTS.COLORMETHODS as any} onChange={(style: any) => update({ style })} width={22} />
              </>
            )}
          />
          <MappingSection<TTextMapData>
            title="Label/Text Mappings"
            info="Shapes whose text shows the value of the metric: the whole text, a part of it (regex) or added after it. The state selector chooses when the text changes."
            focusSeq={focusMatch ? focus?.seq : undefined}
            controller={controller}
            ruleIndex={index}
            focusCellId={focusMatch ? focus?.cellId : undefined}
            prop={rule.textProp}
            regex={rule.textRegEx}
            items={rule.textData}
            onPropChange={(textProp) => set({ textProp })}
            onRegexChange={(textRegEx) => set({ textRegEx })}
            onItemsChange={(textData) => set({ textData })}
            onPickPattern={(i, v) => onChange((r) => ({ ...r, textData: r.textData.map((m, j) => (j === i ? { ...m, pattern: v } : m)) }))}
            newItem={getDefaultTextData}
            testId="text"
            renderFields={(item, update) => (
              <>
                {metricField(item, update)}
                <Picker aria-label="When" value={item.textOn} options={CONSTANTS.TEXT_APPLYON as any} onChange={(textOn: any) => update({ textOn })} width={22} />
                <Picker aria-label="How" value={item.textReplace} options={CONSTANTS.TEXTMETHODS as any} onChange={(textReplace: any) => update({ textReplace })} width={18} />
                {item.textReplace === 'pattern' && item.textOn !== 'n' && (
                  <SuggestInput
                    aria-label="With"
                    value={item.textPattern}
                    placeholder="text or pattern to replace by value"
                    onCommit={(textPattern) => update({ textPattern })}
                  />
                )}
              </>
            )}
          />
          <MappingSection<TlinkMapData>
            title="Link Mappings"
            info="Shapes that open a URL when they are clicked. The URL can use ${_value}, ${_rule} and dashboard variables; 'Params' adds the time range and variables of the dashboard."
            focusSeq={focusMatch ? focus?.seq : undefined}
            controller={controller}
            ruleIndex={index}
            focusCellId={focusMatch ? focus?.cellId : undefined}
            prop={rule.linkProp}
            regex={rule.linkRegEx}
            items={rule.linkData}
            onPropChange={(linkProp) => set({ linkProp })}
            onRegexChange={(linkRegEx) => set({ linkRegEx })}
            onItemsChange={(linkData) => set({ linkData })}
            onPickPattern={(i, v) => onChange((r) => ({ ...r, linkData: r.linkData.map((m, j) => (j === i ? { ...m, pattern: v } : m)) }))}
            newItem={getDefaultLinkData}
            testId="link"
            renderFields={(item, update) => (
              <>
                {metricField(item, update)}
                <Picker aria-label="When" value={item.linkOn} options={CONSTANTS.LINK_APPLYON as any} onChange={(linkOn: any) => update({ linkOn })} width={18} />
                <SuggestInput aria-label="Url" value={item.linkUrl} placeholder="Url" onCommit={(linkUrl) => update({ linkUrl })} />
                <span title={t('Add the current dashboard parameters (time range, variables) to the url')}>
                  <InlineSwitch label={t('Params')} showLabel aria-label="Params" value={item.linkParams} onChange={(e) => update({ linkParams: e.currentTarget.checked })} />
                </span>
              </>
            )}
          />
          <MappingSection<TEventMapData>
            title="Event/Animation Mappings"
            info="Shapes that change when the metric reaches a level: change form, blink, rotate, hide, resize, opacity, animated flow of arrows, text... The level selector chooses the level (All: any level); the value can use ${_value}."
            focusSeq={focusMatch ? focus?.seq : undefined}
            controller={controller}
            ruleIndex={index}
            focusCellId={focusMatch ? focus?.cellId : undefined}
            prop={rule.eventProp}
            regex={rule.eventRegEx}
            items={rule.eventData}
            onPropChange={(eventProp) => set({ eventProp })}
            onRegexChange={(eventRegEx) => set({ eventRegEx })}
            onItemsChange={(eventData) => set({ eventData })}
            onPickPattern={(i, v) => onChange((r) => ({ ...r, eventData: r.eventData.map((m, j) => (j === i ? { ...m, pattern: v } : m)) }))}
            newItem={getDefaultEventData}
            testId="event"
            renderFields={(item, update) => (
              <>
                {metricField(item, update)}
                <Picker
                  aria-label="When"
                  value={Number(item.eventOn)}
                  raw
                  options={[{ text: t('All'), value: -1 }, ...Array.from({ length: levelCount(Number(item.metric) || 0) }, (_, i) => ({ text: `${i}`, value: i }))]}
                  onChange={(eventOn) => update({ eventOn })}
                  width={10}
                />
                <Picker
                  aria-label="Action"
                  value={item.style}
                  options={CONSTANTS.EVENTMETHODS as any}
                  onChange={(style: any) => update(eventStylePatch(item, style))}
                  width={30}
                />
                {isColorEvent(item.style) && (
                  <span data-testid="fc-event-color" title={looksLikeColor(item.value) ? t('Color') : item.value || t('Color')}>
                    {/* a variable or expression has no color of its own: empty swatch */}
                    <ColorPicker color={looksLikeColor(item.value) ? item.value : 'transparent'} onChange={(c) => update({ value: c })} />
                  </span>
                )}
                <SuggestInput
                  aria-label="Value"
                  value={item.value}
                  placeholder={CONSTANTS.EVENTMETHODS.find((m) => m.value === item.style)?.placeholder ?? ''}
                  suggestions={getEventSuggestions(item.style, shapeNames)}
                  onCommit={(v) => update({ value: v })}
                />
              </>
            )}
          />

          <div className={common.row} style={{ marginTop: 8 }}>
            <Button size="sm" variant="destructive" icon="trash-alt" onClick={onRemove}>
              {t('Remove Rule')}
            </Button>
            <Button size="sm" variant="secondary" icon="copy" onClick={onClone}>
              {t('Copy Rule')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

/** Short name of a metric for lists and titles */
function metricLabel(view: TIRuleData): string {
  if (view.metricType === 'table') {
    return `${t('table')} ${view.refId || '?'}${view.column ? ` / ${view.column}` : ''}`;
  }
  const host = view.host || (view.hostOnly ? view.alias : '');
  const pattern = view.pattern && view.pattern.length > 0 ? view.pattern : t('(no metric)');
  return host ? `${pattern} @ ${host}` : pattern;
}

/* ------------------------------------------------------------------ */
/* Settings of one metric of a rule                                    */
/* ------------------------------------------------------------------ */
interface MetricBodyProps {
  /** the rule seen with the settings of this metric */
  view: TIRuleData;
  /** number of the metric (1 = main) */
  n: number;
  ruleIndex: number;
  alias: string;
  controller: FlowchartingController | undefined;
  /** applied on the latest view of the metric */
  onChange: (upd: (view: TIRuleData) => TIRuleData) => void;
}

const MetricBody: React.FC<MetricBodyProps> = ({ view, n, ruleIndex, alias, controller, onChange }) => {
  const common = useStyles2(getCommonStyles);
  const rule = view;
  const set = (patch: Partial<TIRuleData>) => onChange((v) => ({ ...v, ...patch }));
  const setView = (next: TIRuleData) => onChange(() => next);

  const metricNames = controller?.getMetricNames() ?? [];
  // rule named like a host: only the series of that host (label "host" of the data source)
  const [allHosts, setAllHosts] = useState(false);
  const ruleHost = rule.host || alias;
  const hostSuggestions = controller?.getMetricSuggestionsForHost(allHosts ? '' : ruleHost) ?? { suggestions: [], host: null };
  const serieHosts = controller?.getSerieHosts() ?? [];
  const runtimeSeries = controller ? controller.getRuleSeries(ruleIndex, n) : null;
  // warning only when the series come from several hosts (rules grouping series on purpose stay valid)
  const mixedHosts =
    !!runtimeSeries && !(rule.host || rule.hostOnly) && new Set(runtimeSeries.map((s) => s.host.trim()).filter((h) => h)).size > 1;
  const metricSuggestions = hostSuggestions.suggestions;
  const hostFiltered = !allHosts && hostSuggestions.host !== null;
  const ruleIsHost = !!controller && controller.getMetricSuggestionsForHost(ruleHost).host !== null;
  const tableNames = controller?.getTableNames() ?? [];
  const columns = controller?.getColumnsForTable(rule.refId) ?? [];

  return (
    <>
      <Row label="Metrics type" title="Only one type of queries by metric: Series or table">
        <Picker
          aria-label="Metrics type"
          value={rule.metricType}
          options={CONSTANTS.METRIC_TYPES as any}
          onChange={(metricType: any) => set({ metricType })}
        />
      </Row>
      <div className={common.hint} data-testid="fc-received-metrics">
        {t('Received: {series} series, {tables} tables', { series: metricNames.length, tables: tableNames.length })}
      </div>
      {rule.metricType === 'serie' ? (
        <Row label="Apply to metrics" title="Name or regex of metric. Specify regex using /my.*regex/ syntax">
          <MetricPatternInput
            aria-label="Apply to metrics"
            value={rule.pattern}
            suggestions={metricSuggestions}
            placeholder="Name or regex of metric"
            onCommit={(pattern) => set({ pattern })}
          />
        </Row>
      ) : null}
      {rule.metricType === 'serie' && (
        <Row label="Host" title="Use only the series of this host (label host of the data source), even if other hosts have series with the same name. Empty: all hosts">
          <SuggestInput
            aria-label="Rule host"
            value={rule.host || (rule.hostOnly ? alias : '')}
            suggestions={serieHosts}
            placeholder="all hosts"
            onCommit={(host) => set({ host: host.trim(), hostOnly: false })}
          />
        </Row>
      )}
      {rule.metricType === 'serie' && runtimeSeries && (
        <div className={mixedHosts ? common.error : common.hint} data-testid="fc-rule-series">
          {t('Uses {n} series', { n: runtimeSeries.length })}
          {runtimeSeries.length > 0 ? ` (${[...new Set(runtimeSeries.map((s) => s.host || t('no host label')))].slice(0, 6).join(', ')})` : ''}
          {mixedHosts ? t(': several hosts, choose the host above to keep only one') : ''}
        </div>
      )}
      {rule.metricType === 'serie' && ruleIsHost && (
        <div className={common.hint} data-testid="fc-metrics-host-filter">
          {hostFiltered
            ? t('List: {n} series of host {host}.', { n: metricSuggestions.length, host: String(hostSuggestions.host) }) + ' '
            : t('List: series of all hosts.') + ' '}
          <Button size="sm" variant="secondary" fill="text" onClick={() => setAllHosts(!allHosts)}>
            {hostFiltered ? t('Show all hosts') : t('Only this host')}
          </Button>
        </div>
      )}
      {rule.metricType === 'serie' ? null : (
        <>
          <Row label="Apply to table" title="RefId of the query returning a table">
            <SuggestInput
              aria-label="Apply to table"
              value={rule.refId}
              suggestions={tableNames}
              placeholder="select a table"
              onCommit={(refId) => set({ refId })}
            />
          </Row>
          <Row label="Apply to column">
            <SuggestInput
              aria-label="Apply to column"
              value={rule.column}
              suggestions={columns}
              placeholder="select a column"
              onCommit={(column) => set({ column })}
            />
          </Row>
        </>
      )}
      <Row label="Aggregation">
        <Picker
          aria-label="Aggregation"
          value={rule.aggregation}
          options={CONSTANTS.AGGREGATION_TYPES}
          onChange={(aggregation) => set({ aggregation })}
        />
      </Row>

      {/* TYPE */}
      <SectionTitle title="Type" />
      <Row label="Type">
        <Picker aria-label="Value type" value={rule.type} options={CONSTANTS.VALUE_TYPES as any} onChange={(type: any) => set({ type })} />
      </Row>
      {rule.type === 'date' && (
        <Row label="Date Format">
          <SuggestInput
            aria-label="Date format"
            value={rule.dateFormat}
            suggestions={CONSTANTS.VALUE_DATEFORMAT_TYPES.map((d) => d.value)}
            onCommit={(dateFormat) => set({ dateFormat })}
          />
        </Row>
      )}
      {rule.type === 'string' && (
        <Row label="Sanitize HTML">
          <InlineSwitch aria-label="Sanitize HTML" value={rule.sanitize} onChange={(e) => set({ sanitize: e.currentTarget.checked })} />
        </Row>
      )}
      {rule.type === 'number' && (
        <>
          <Row label="Unit">
            <div className={common.grow}>
              <UnitPicker value={rule.unit} onChange={(unit) => set({ unit: unit ?? 'none' })} />
            </div>
          </Row>
          <Row label="Decimals">
            <SuggestInput
              aria-label="Decimals"
              type="number"
              width={10}
              placeholder="2"
              value={rule.decimals === null || rule.decimals === undefined ? '' : String(rule.decimals)}
              onCommit={(v) => set({ decimals: v === '' || isNaN(Number(v)) ? 2 : Number(v) })}
            />
          </Row>
        </>
      )}

      {/* THRESHOLDS */}
      {(rule.type === 'number' || rule.type === 'string') && <ThresholdsSection rule={rule} onChange={setView} />}

      {/* TOOLTIPS */}
      <TooltipSection rule={rule} set={set} />

      {/* VALUE MAPPINGS */}
      {rule.type === 'string' && <ValueMapsSection rule={rule} set={set} />}
    </>
  );
};

function getEventSuggestions(style: string, shapeNames: string[]): string[] {
  let result = GFVariables.getAvailableLocalVarNames();
  const elt = CONSTANTS.EVENTMETHODS.find((x) => x.value === style);
  if (elt && elt.typeahead) {
    return result.concat(elt.typeahead.split('|'));
  }
  if (style === 'shape') {
    result = result.concat(shapeNames);
  }
  return result;
}

/* ------------------------------------------------------------------ */
const ThresholdsSection: React.FC<{ rule: TIRuleData; onChange: (r: TIRuleData) => void }> = ({ rule, onChange }) => {
  const styles = useStyles2(getStyles);
  const count = rule.colors.length;
  const title = rule.invert
    ? t('Thresholds (0 : Ok > ... > {n} : Critical)', { n: count - 1 })
    : t('Thresholds ({n} : Critical > ... > 0 : Ok)', { n: count - 1 });
  return (
    <div data-testid="fc-thresholds">
      <SectionTitle title={title} />
      {rule.colors.map((color, index) => (
        <div className={styles.thresholdRow} key={index}>
          <IconButton
            name="times"
            aria-label="Delete this color"
            tooltip={t('Delete this color')}
            disabled={count <= 1}
            onClick={() => onChange(removeColor(rule, index))}
          />
          <IconButton name="plus" aria-label="Add a new color" tooltip={t('Add a new color')} onClick={() => onChange(addColor(rule, index))} />
          <ColorPicker
            color={color}
            onChange={(c) => {
              const colors = [...rule.colors];
              colors[index] = c;
              onChange({ ...rule, colors });
            }}
          />
          {index === 0 ? (
            <span style={{ flex: 1 }}>{rule.type === 'number' ? t('Base') : t('Default')}</span>
          ) : rule.type === 'number' ? (
            <SuggestInput
              aria-label={`Threshold ${index}`}
              type="number"
              value={rule.thresholds[index - 1] === undefined || rule.thresholds[index - 1] === null ? '' : String(rule.thresholds[index - 1])}
              title="Apply color when value is equal or upper"
              onCommit={(v) => {
                const thresholds = [...rule.thresholds];
                thresholds[index - 1] = parseFloat(v);
                onChange({ ...rule, thresholds });
              }}
            />
          ) : (
            <SuggestInput
              aria-label={`Pattern ${index}`}
              value={rule.stringThresholds[index - 1] ?? ''}
              placeholder="pattern"
              title="Apply color when pattern is true (regex: /.../)"
              onCommit={(v) => {
                const stringThresholds = [...rule.stringThresholds];
                stringThresholds[index - 1] = v;
                onChange({ ...rule, stringThresholds });
              }}
            />
          )}
          <span className={styles.level} title={t('Level')}>
            {levelOfRow(rule, index)}
          </span>
        </div>
      ))}
      <Row label="Invert" title="Invert level state and color">
        <InlineSwitch aria-label="Invert" value={rule.invert} onChange={(e) => onChange(invertRule(rule, e.currentTarget.checked))} />
      </Row>
      {rule.type === 'number' && (
        <Row label="Gradient" title="Apply gradient color according to the value">
          <InlineSwitch aria-label="Gradient" value={rule.gradient} onChange={(e) => onChange({ ...rule, gradient: e.currentTarget.checked })} />
        </Row>
      )}
      <Row label="Icon state" title="Display a warning icon when state > 0">
        <InlineSwitch aria-label="Icon state" value={rule.overlayIcon} onChange={(e) => onChange({ ...rule, overlayIcon: e.currentTarget.checked })} />
      </Row>
    </div>
  );
};

/* ------------------------------------------------------------------ */
const TooltipSection: React.FC<{ rule: TIRuleData; set: (p: Partial<TIRuleData>) => void }> = ({ rule, set }) => (
  <div>
    <SectionTitle title="Tooltips" />
    <Row label="Display metrics" title="Add tooltips metrics and graphs on shapes (defined in color mappings)">
      <InlineSwitch aria-label="Display metrics" value={rule.tooltip} onChange={(e) => set({ tooltip: e.currentTarget.checked })} />
    </Row>
    {rule.tooltip && (
      <>
        <Row label="Label">
          <SuggestInput aria-label="Tooltip label" value={rule.tooltipLabel} placeholder="auto" onCommit={(tooltipLabel) => set({ tooltipLabel })} />
        </Row>
        <Row label="When state is">
          <Picker aria-label="Tooltip when" value={rule.tooltipOn} options={CONSTANTS.TOOLTIP_APPLYON as any} onChange={(tooltipOn: any) => set({ tooltipOn })} />
        </Row>
        <Row label="Direction">
          <Picker aria-label="Tooltip direction" value={rule.tpDirection} options={CONSTANTS.TOOLTIP_DIRECTION_TYPES as any} onChange={(tpDirection: any) => set({ tpDirection })} />
        </Row>
        <Row label="Color with state">
          <InlineSwitch aria-label="Color with state" value={rule.tooltipColors} onChange={(e) => set({ tooltipColors: e.currentTarget.checked })} />
        </Row>
        <Row label="Display graph">
          <InlineSwitch aria-label="Display graph" value={rule.tpGraph} onChange={(e) => set({ tpGraph: e.currentTarget.checked })} />
        </Row>
        {rule.tpGraph && (
          <>
            <Row label="Graph type">
              <Picker aria-label="Graph type" value={rule.tpGraphType} options={CONSTANTS.TOOLTIP_GRAPH_TYPES as any} onChange={(tpGraphType: any) => set({ tpGraphType })} />
            </Row>
            <Row label="Graph size">
              <Picker aria-label="Graph size" value={rule.tpGraphSize} options={CONSTANTS.TOOLTIP_GRAPH_SIZE_TYPES as any} onChange={(tpGraphSize: any) => set({ tpGraphSize })} />
            </Row>
            <Row label="Y-Min / Y-Max">
              <SuggestInput
                aria-label="Y-Min"
                type="number"
                width={10}
                placeholder="auto"
                value={rule.tpGraphLow === null ? '' : String(rule.tpGraphLow)}
                onCommit={(v) => set({ tpGraphLow: v === '' ? null : Number(v) })}
              />
              <SuggestInput
                aria-label="Y-Max"
                type="number"
                width={10}
                placeholder="auto"
                value={rule.tpGraphHigh === null ? '' : String(rule.tpGraphHigh)}
                onCommit={(v) => set({ tpGraphHigh: v === '' ? null : Number(v) })}
              />
            </Row>
            <Row label="Scale type">
              <Picker aria-label="Scale type" value={rule.tpGraphScale} options={CONSTANTS.TOOLTIP_GRAPH_SCALE_TYPES as any} onChange={(tpGraphScale: any) => set({ tpGraphScale })} />
            </Row>
          </>
        )}
      </>
    )}
  </div>
);

/* ------------------------------------------------------------------ */
interface MappingSectionProps<T extends { pattern: string; hidden: boolean }> {
  /** index of the rule: its shapes are highlighted when the pointer is over the rule, but not over a mapping */
  ruleIndex: number;
  title: string;
  /** short explanation shown by the info icon */
  info: string;
  /** click on a shape: the section opens when one of its mappings matches it */
  focusSeq?: number;
  controller: FlowchartingController | undefined;
  /** shape clicked in the diagram: the mappings that match it are highlighted */
  focusCellId?: string;
  prop: TPropertieKey;
  regex: boolean;
  items: T[];
  onPropChange: (p: TPropertieKey) => void;
  onRegexChange: (b: boolean) => void;
  onItemsChange: (items: T[]) => void;
  /** applied on the latest options (the click in the graph happens later) */
  onPickPattern: (index: number, pattern: string) => void;
  newItem: () => T;
  renderFields: (item: T, update: (patch: Partial<T>) => void) => React.ReactNode;
  testId: string;
}

function MappingSection<T extends { pattern: string; hidden: boolean }>(props: MappingSectionProps<T>) {
  const { ruleIndex, title, info, focusSeq, controller, focusCellId, prop, regex, items, onPropChange, onRegexChange, onItemsChange, onPickPattern, newItem, renderFields, testId } =
    props;
  const common = useStyles2(getCommonStyles);
  const [mappingIndex, setMappingIndex] = useState<number | null>(null);
  // a pending "select in graph" started here targets a row by index: cancel it when this list
  // changes size or when the section is unmounted (rule collapsed, removed...)
  const pickingRef = useRef(0);
  const itemsCount = items.length;
  useEffect(() => {
    if (pickingRef.current) {
      const token = pickingRef.current;
      pickingRef.current = 0;
      controller?.cancelMapping(token);
    }
  }, [itemsCount, controller]);
  useEffect(
    () => () => {
      if (pickingRef.current) {
        const token = pickingRef.current;
        pickingRef.current = 0;
        controller?.cancelMapping(token);
      }
    },
    [controller]
  );
  const cellNames = controller?.getCellNames(prop) ?? [];
  const focusName = focusCellId !== undefined ? controller?.getCellProp(prop, focusCellId) : null;
  const updateItem = (index: number, patch: Partial<T>) => {
    const next = [...items];
    next[index] = { ...next[index], ...patch };
    onItemsChange(next);
  };
  const removeItem = (index: number) => {
    // indexes shift: cancel a pending "select in graph" on this list
    if (mappingIndex !== null) {
      controller?.cancelMapping();
      setMappingIndex(null);
    }
    controller?.unselectCells(prop, items[index].pattern, regex);
    onItemsChange(items.filter((_, i) => i !== index));
  };
  const duplicateItem = (index: number) => {
    // indexes shift: cancel a pending "select in graph" on this list
    if (mappingIndex !== null) {
      controller?.cancelMapping();
      setMappingIndex(null);
    }
    const next = [...items];
    next.splice(index + 1, 0, { ...items[index] });
    onItemsChange(next);
  };
  const isMapping = mappingIndex !== null && !!controller?.isMapping();
  const isFocused = (item: T) =>
    focusName !== null && focusName !== undefined && utils.matchString(focusName, item.pattern, regex);
  // collapsed by default; opens when a shape clicked in the diagram matches one of its mappings
  const [open, setOpen] = useState(() => focusCellId !== undefined && items.some(isFocused));
  const [seenFocus, setSeenFocus] = useState(focusSeq);
  if (seenFocus !== focusSeq) {
    setSeenFocus(focusSeq);
    if (focusCellId !== undefined && items.some(isFocused)) {
      setOpen(true);
    }
  }

  return (
    <div data-testid={`fc-map-${testId}`}>
      <div className={common.sectionHeader}>
        <span
          className={common.sectionToggle}
          role="button"
          tabIndex={0}
          aria-expanded={open}
          data-testid={`fc-map-${testId}-toggle`}
          onClick={() => setOpen(!open)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setOpen(!open);
            }
          }}
        >
          <Icon name={open ? 'angle-down' : 'angle-right'} />
          <span>{t(title)}</span>
          <span className={common.sectionCount}>({items.length})</span>
        </span>
        <Tooltip content={t(info)} placement="top">
          <Icon name="info" className={common.sectionInfo} aria-label={t('Information')} tabIndex={0} data-testid={`fc-map-${testId}-info`} />
        </Tooltip>
        <Button
          size="sm"
          variant="secondary"
          fill="text"
          icon="plus"
          onClick={() => {
            setOpen(true);
            onItemsChange([...items, newItem()]);
          }}
          data-testid={`fc-add-${testId}`}
        >
          {t('Add')}
        </Button>
      </div>
      {open && (
      <>
      <Row label="Identify by" title="Type of data in field 'What': ID (unique) or LABEL">
        <Picker aria-label="Identify by" value={prop} options={CONSTANTS.IDENT_TYPES} onChange={onPropChange} width={12} />
        <InlineSwitch
          label={t('Regular expression')}
          showLabel
          aria-label="Regular expression"
          value={regex}
          onChange={(e) => onRegexChange(e.currentTarget.checked)}
        />
      </Row>
      {items.map((item, index) => {
        const focused = isFocused(item);
        return (
        <div
          key={index}
          className={cx(common.card, item.hidden && common.cardHidden, focused && common.cardFocus)}
          data-fc-focus={focused ? 'true' : undefined}
          onMouseEnter={() => {
            // over a mapping: only its own shapes are marked (not those of the whole rule)
            controller?.unhighlightRule(ruleIndex);
            controller?.selectCells(prop, item.pattern, regex);
          }}
          onMouseLeave={() => {
            controller?.unselectCells(prop, item.pattern, regex);
            // still inside the rule: back to the shapes of the rule
            controller?.highlightRule(ruleIndex);
          }}
          data-testid={`fc-map-${testId}-${index}`}
        >
          <div className={common.row}>
            <IconButton name="times" aria-label="Delete this mapping object" tooltip={t('Delete this mapping object')} onClick={() => removeItem(index)} />
            <IconButton name="copy" aria-label="Duplicate this mapping" tooltip={t('Duplicate this mapping')} onClick={() => duplicateItem(index)} />
            <IconButton
              name={item.hidden ? 'eye-slash' : 'eye'}
              aria-label={item.hidden ? 'Show/enable this mapping' : 'Hide/disable this mapping'}
              tooltip={item.hidden ? t('Show/enable this mapping') : t('Hide/disable this mapping')}
              onClick={() => updateItem(index, { hidden: !item.hidden } as Partial<T>)}
            />
            {isMapping && mappingIndex === index ? (
              <IconButton
                name="times-circle"
                aria-label="Cancel selection in the graph"
                tooltip={t('Cancel selection in the graph')}
                variant="destructive"
                onClick={() => {
                  pickingRef.current = 0;
                  controller?.cancelMapping();
                  setMappingIndex(null);
                }}
              />
            ) : (
              <IconButton
                name="link"
                aria-label="Select the object in the graph"
                tooltip={t('Select the object in the graph')}
                disabled={!controller?.isReady()}
                onClick={() => {
                  const token = controller?.startMapping(prop, (v) => {
                    pickingRef.current = 0;
                    setMappingIndex(null);
                    onPickPattern(index, v);
                  });
                  if (token) {
                    pickingRef.current = token;
                    setMappingIndex(index);
                  }
                }}
              />
            )}
            <SuggestInput
              aria-label="What"
              value={item.pattern}
              suggestions={cellNames}
              placeholder={prop === 'id' ? 'id or regex of shape' : 'label or regex of shape'}
              title="Specify regex using /my.*regex/ syntax or complete id/label of shape (see inspect tab)"
              onCommit={(pattern) => updateItem(index, { pattern } as Partial<T>)}
            />
          </div>
          <div className={common.row}>{renderFields(item, (patch) => updateItem(index, patch))}</div>
        </div>
        );
      })}
      </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
const ValueMapsSection: React.FC<{ rule: TIRuleData; set: (p: Partial<TIRuleData>) => void }> = ({ rule, set }) => {
  const common = useStyles2(getCommonStyles);
  const vars = GFVariables.getAvailableLocalVarNames();
  return (
    <div data-testid="fc-valuemaps">
      <SectionTitle title="Value Mappings" />
      <Row label="Type">
        <Picker aria-label="Value mapping type" value={rule.mappingType} options={CONSTANTS.VALUEMAPPINGTYPES} onChange={(mappingType) => set({ mappingType })} />
      </Row>
      {rule.mappingType === 1 &&
        rule.valueData.map((m: TValueMapData, i) => (
          <div className={common.row} key={i}>
            <IconButton name="times" aria-label="Delete value map" onClick={() => set({ valueData: rule.valueData.filter((_, j) => j !== i) })} />
            <SuggestInput
              aria-label="Value"
              value={m.value ?? ''}
              placeholder="Value"
              onCommit={(v) => set({ valueData: rule.valueData.map((x, j) => (j === i ? { ...x, value: v || undefined } : x)) })}
            />
            <SuggestInput
              aria-label="Text"
              value={m.text ?? ''}
              placeholder="Text"
              suggestions={vars}
              onCommit={(v) => set({ valueData: rule.valueData.map((x, j) => (j === i ? { ...x, text: v || undefined } : x)) })}
            />
          </div>
        ))}
      {rule.mappingType === 2 &&
        rule.rangeData.map((m: TRangeMapData, i) => (
          <div className={common.row} key={i}>
            <IconButton name="times" aria-label="Delete range map" onClick={() => set({ rangeData: rule.rangeData.filter((_, j) => j !== i) })} />
            <SuggestInput
              aria-label="From"
              width={8}
              value={m.from ?? ''}
              placeholder="min"
              onCommit={(v) => set({ rangeData: rule.rangeData.map((x, j) => (j === i ? { ...x, from: v || undefined } : x)) })}
            />
            <SuggestInput
              aria-label="To"
              width={8}
              value={m.to ?? ''}
              placeholder="max"
              onCommit={(v) => set({ rangeData: rule.rangeData.map((x, j) => (j === i ? { ...x, to: v || undefined } : x)) })}
            />
            <SuggestInput
              aria-label="Text"
              value={m.text ?? ''}
              placeholder="replace with"
              suggestions={vars}
              onCommit={(v) => set({ rangeData: rule.rangeData.map((x, j) => (j === i ? { ...x, text: v || undefined } : x)) })}
            />
          </div>
        ))}
      <Button
        size="sm"
        variant="secondary"
        icon="plus"
        onClick={() =>
          rule.mappingType === 1
            ? set({ valueData: [...rule.valueData, getDefaultValueData()] })
            : set({ rangeData: [...rule.rangeData, getDefaultRangeData()] })
        }
      >
        {t('Add')}
      </Button>
    </div>
  );
};
