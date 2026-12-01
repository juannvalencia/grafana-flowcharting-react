import React, { useEffect, useId, useMemo, useReducer, useRef, useState } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2, StandardEditorContext } from '@grafana/data';
import { Combobox, ComboboxOption, Dropdown, Icon, IconButton, Input, Menu, RadioButtonGroup, useStyles2 } from '@grafana/ui';
import type { FlowchartingController } from '../core/controller';
import { describeFilter, filterMetrics } from './metricFilter';
import { getLang, LANGS, setLang, t, useLang } from '../i18n';

/** Controller of the edited panel (shared through the panel instance state) */
export function useController(context: StandardEditorContext<any, any>): FlowchartingController | undefined {
  const controller: FlowchartingController | undefined = context.instanceState?.controller;
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (!controller) {
      return;
    }
    let scheduled = false;
    // coalesce notifications (one per data refresh)
    return controller.subscribe(() => {
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(() => {
          scheduled = false;
          force();
        });
      }
    });
  }, [controller]);
  return controller;
}

export const getCommonStyles = (theme: GrafanaTheme2) => ({
  section: css({
    marginBottom: theme.spacing(2),
  }),
  sectionTitle: css({
    fontSize: theme.typography.bodySmall.fontSize,
    fontWeight: theme.typography.fontWeightMedium,
    color: theme.colors.text.secondary,
    textTransform: 'uppercase',
    margin: theme.spacing(1, 0, 0.5, 0),
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
  }),
  row: css({
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(0.5),
    marginBottom: theme.spacing(0.5),
  }),
  card: css({
    border: `1px solid ${theme.colors.border.weak}`,
    borderRadius: theme.shape.radius.default,
    padding: theme.spacing(0.5),
    marginBottom: theme.spacing(0.5),
    background: theme.colors.background.primary,
  }),
  sectionHeader: css({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(0.5),
    margin: theme.spacing(1, 0, 0.5, 0),
    borderBottom: `1px solid ${theme.colors.border.weak}`,
  }),
  sectionToggle: css({
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(0.5),
    cursor: 'pointer',
    fontSize: theme.typography.bodySmall.fontSize,
    fontWeight: theme.typography.fontWeightMedium,
    color: theme.colors.text.secondary,
    textTransform: 'uppercase',
    padding: theme.spacing(0.25, 0),
    '&:hover': { color: theme.colors.text.primary },
  }),
  sectionCount: css({
    textTransform: 'none',
    fontWeight: theme.typography.fontWeightRegular,
  }),
  sectionInfo: css({
    color: theme.colors.text.secondary,
    cursor: 'help',
    border: '1px solid currentColor',
    borderRadius: '50%',
    padding: 1,
    '&:hover': { color: theme.colors.text.primary },
  }),
  cardFocus: css({
    border: `1px solid ${theme.colors.primary.border}`,
    boxShadow: `0 0 0 1px ${theme.colors.primary.border}`,
  }),
  cardHidden: css({
    opacity: 0.55,
  }),
  label: css({
    fontSize: theme.typography.bodySmall.fontSize,
    color: theme.colors.text.secondary,
    minWidth: 80,
  }),
  grow: css({
    flex: '1 1 120px',
    minWidth: 100,
  }),
  error: css({
    color: theme.colors.error.text,
    fontSize: theme.typography.bodySmall.fontSize,
  }),
  muted: css({
    color: theme.colors.text.secondary,
    fontSize: theme.typography.bodySmall.fontSize,
  }),
  hint: css({
    color: theme.colors.text.secondary,
    fontSize: theme.typography.bodySmall.fontSize,
    margin: theme.spacing(0, 0, 0.5, 0),
  }),
  swatch: css({
    display: 'inline-block',
    width: 12,
    height: 12,
    border: `1px solid ${theme.colors.border.medium}`,
    verticalAlign: 'middle',
  }),
});

export interface Suggestion {
  value: string;
  description?: string;
}

/**
 * Text of a field when it does not fit in it (null if it fits). Used as the native tooltip title:
 * the user sees the whole text by leaving the pointer over the field.
 */
export function overflowText(root: HTMLElement | null): string | null {
  if (!root) {
    return null;
  }
  const el = root.matches('input, textarea') ? (root as HTMLInputElement) : root.querySelector<HTMLInputElement>('input, textarea');
  if (el && el.value && el.scrollWidth > el.clientWidth + 1) {
    return el.value;
  }
  return null;
}

/** title of a field: its full text when it is cut, followed by the help text if any */
export function fieldTitle(full: string | null, help?: string): string | undefined {
  if (full) {
    return help ? `${full}\n\n${help}` : full;
  }
  return help;
}

interface SuggestInputProps {
  value: string;
  onCommit: (value: string) => void;
  /** values, optionally with a description (e.g. the labels of a series: host) */
  suggestions?: Array<string | Suggestion>;
  placeholder?: string;
  width?: number;
  title?: string;
  'aria-label'?: string;
  type?: 'text' | 'number';
  onFocus?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  invalid?: boolean;
  id?: string;
}

/**
 * Text input committing its value on blur / Enter (like ng-model-onblur of 0.9.0),
 * with optional suggestions (bs-typeahead) through a native datalist.
 */
export const SuggestInput: React.FC<SuggestInputProps> = ({
  value,
  onCommit,
  suggestions,
  placeholder,
  width,
  title,
  type,
  onFocus,
  onMouseEnter,
  onMouseLeave,
  invalid,
  id,
  ...rest
}) => {
  const [local, setLocal] = useState(value ?? '');
  const [fullText, setFullText] = useState<string | null>(null);
  const [prevValue, setPrevValue] = useState(value);
  if (prevValue !== value) {
    // the option changed outside of this input (undo, other editor...)
    setPrevValue(value);
    setLocal(value ?? '');
  }
  const listId = useId();
  const items: Suggestion[] = useMemo(
    () => (suggestions || []).map((s) => (typeof s === 'string' ? { value: s } : s)),
    [suggestions]
  );
  const shown = useMemo(() => {
    if (items.length === 0) {
      return [];
    }
    const q = (local ?? '').toLowerCase();
    const matches = (s: Suggestion) => `${s.value} ${s.description ?? ''}`.toLowerCase().includes(q);
    const filtered = q.length > 0 && !items.some((s) => s.value === local) ? items.filter(matches) : items;
    return filtered.slice(0, 300);
  }, [items, local]);
  const commit = () => {
    if ((local ?? '') !== (value ?? '')) {
      onCommit(local);
    }
  };
  return (
    <div
      onMouseEnter={(e) => {
        setFullText(overflowText(e.currentTarget));
        onMouseEnter?.();
      }}
      onMouseLeave={onMouseLeave}
      style={{ flex: width ? undefined : '1 1 120px', minWidth: 80, display: 'flex', alignItems: 'center', gap: 2 }}
    >
      <Input
        id={id}
        type={type ?? 'text'}
        value={local}
        width={width}
        placeholder={placeholder !== undefined ? t(placeholder) : undefined}
        title={fieldTitle(fullText, title !== undefined ? t(title) : undefined)}
        invalid={invalid}
        aria-label={rest['aria-label']}
        list={shown.length > 0 ? listId : undefined}
        onChange={(e) => setLocal(e.currentTarget.value)}
        onBlur={commit}
        onFocus={onFocus}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
          }
        }}
      />
      {items.length > 0 && (
        <Dropdown
          placement="bottom-end"
          overlay={() => (
            <Menu>
              {items.slice(0, 300).map((s, i) => (
                <Menu.Item
                  key={`${s.value}|${s.description ?? ''}|${i}`}
                  label={s.value}
                  description={s.description}
                  onClick={() => {
                    setLocal(s.value);
                    if (s.value !== (value ?? '')) {
                      onCommit(s.value);
                    }
                  }}
                />
              ))}
            </Menu>
          )}
        >
          <IconButton
            name="angle-down"
            aria-label={`List: ${rest['aria-label'] ?? 'values'}`}
            tooltip={t('List: {name}', { name: t(rest['aria-label'] ?? 'values') })}
          />
        </Dropdown>
      )}
      {shown.length > 0 && (
        <datalist id={listId}>
          {shown.map((s, i) => (
            <option key={`${s.value}|${i}`} value={s.value} label={s.description ? `${s.value} (${s.description})` : undefined} />
          ))}
        </datalist>
      )}
    </div>
  );
};

const MAX_SHOWN = 500;

const getPatternStyles = (theme: GrafanaTheme2) => ({
  root: css({
    flex: '1 1 200px',
    minWidth: 120,
    display: 'flex',
    flexDirection: 'column',
  }),
  line: css({
    display: 'flex',
    alignItems: 'center',
    gap: 2,
  }),
  panel: css({
    marginTop: 2,
    border: `1px solid ${theme.colors.border.medium}`,
    borderRadius: theme.shape.radius.default,
    background: theme.colors.background.secondary,
  }),
  summary: css({
    padding: theme.spacing(0.5, 1),
    fontSize: theme.typography.bodySmall.fontSize,
    color: theme.colors.text.secondary,
    borderBottom: `1px solid ${theme.colors.border.weak}`,
  }),
  error: css({
    padding: theme.spacing(0.5, 1),
    fontSize: theme.typography.bodySmall.fontSize,
    color: theme.colors.error.text,
  }),
  list: css({
    maxHeight: 260,
    overflowY: 'auto',
    overscrollBehavior: 'contain',
  }),
  option: css({
    display: 'flex',
    alignItems: 'baseline',
    gap: theme.spacing(1),
    padding: theme.spacing(0.25, 1),
    cursor: 'pointer',
    fontSize: theme.typography.bodySmall.fontSize,
  }),
  active: css({
    background: theme.colors.action.hover,
  }),
  check: css({
    flex: '0 0 14px',
    color: theme.colors.success.text,
  }),
  value: css({
    color: theme.colors.text.primary,
    wordBreak: 'break-all',
  }),
  desc: css({
    color: theme.colors.text.secondary,
    marginLeft: 'auto',
    textAlign: 'right',
    wordBreak: 'break-all',
  }),
  more: css({
    padding: theme.spacing(0.5, 1),
    fontSize: theme.typography.bodySmall.fontSize,
    color: theme.colors.text.secondary,
    fontStyle: 'italic',
  }),
});

interface MetricPatternInputProps {
  value: string;
  onCommit: (value: string) => void;
  suggestions: Suggestion[];
  placeholder?: string;
  'aria-label': string;
}

/**
 * "Apply to metrics": text input (committed on blur / Enter) with a list below it that
 * filters the received series while typing, as text or as a regex, and marks those the
 * rule applies to. Scrollable with the mouse; arrows / PageUp / PageDown / Enter / Esc.
 */
export const MetricPatternInput: React.FC<MetricPatternInputProps> = ({ value, onCommit, suggestions, placeholder, ...rest }) => {
  const styles = useStyles2(getPatternStyles);
  const label = rest['aria-label'];
  const [local, setLocal] = useState(value ?? '');
  const [prevValue, setPrevValue] = useState(value);
  if (prevValue !== value) {
    setPrevValue(value);
    setLocal(value ?? '');
  }
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [active, setActive] = useState(-1);
  const [fullText, setFullText] = useState<string | null>(null);
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // last pointer position over the list: scrolling fires mousemove without moving the pointer
  const pointer = useRef({ x: -1, y: -1 });
  const result = useMemo(() => filterMetrics(suggestions, local, showAll), [suggestions, local, showAll]);
  const shown = useMemo(() => result.items.slice(0, MAX_SHOWN), [result]);
  const visible = open && (suggestions.length > 0 || !!result.error);

  useEffect(() => {
    if (active >= 0) {
      listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [active]);

  const commit = (v: string) => {
    if (v !== (value ?? '')) {
      onCommit(v);
    }
  };
  const close = () => {
    setOpen(false);
    setShowAll(false);
    setActive(-1);
  };
  const pick = (v: string) => {
    setLocal(v);
    commit(v);
    close();
  };
  const move = (delta: number) => {
    if (shown.length === 0) {
      return;
    }
    setActive((a) => (a < 0 ? (delta > 0 ? 0 : shown.length - 1) : Math.max(0, Math.min(shown.length - 1, a + delta))));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
      case 'PageDown':
      case 'PageUp': {
        e.preventDefault();
        const step = e.key === 'PageDown' ? 10 : e.key === 'PageUp' ? -10 : e.key === 'ArrowDown' ? 1 : -1;
        if (!visible) {
          setOpen(true);
          setActive(step > 0 ? 0 : -1);
        } else {
          move(step);
        }
        break;
      }
      case 'Enter':
        e.preventDefault();
        if (visible && active >= 0 && active < shown.length) {
          pick(shown[active].value);
        } else {
          commit(local);
          close();
        }
        break;
      case 'Escape':
        if (visible) {
          // close the list without leaving the panel editor
          e.preventDefault();
          e.stopPropagation();
          close();
        }
        break;
    }
  };

  const optionId = (i: number) => `${listId}-o${i}`;

  return (
    <div className={styles.root}>
      <div className={styles.line} onMouseEnter={(e) => setFullText(overflowText(e.currentTarget))}>
        <Input
          ref={inputRef}
          value={local}
          title={fieldTitle(fullText)}
          placeholder={placeholder !== undefined ? t(placeholder) : undefined}
          aria-label={label}
          role="combobox"
          aria-expanded={visible}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={visible && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          onChange={(e) => {
            setLocal(e.currentTarget.value);
            setOpen(true);
            setShowAll(false);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            commit(local);
            close();
          }}
          onKeyDown={onKeyDown}
        />
        {suggestions.length > 0 && (
          // mousedown default prevented: the input keeps the focus
          <span onMouseDown={(e) => e.preventDefault()}>
            <IconButton
              name={visible && showAll ? 'angle-up' : 'angle-down'}
              aria-label={`List: ${label}`}
              tooltip={t('List: {name}', { name: t(label ?? 'values') })}
              onClick={() => {
                if (visible && showAll) {
                  close();
                } else {
                  setShowAll(true);
                  setOpen(true);
                  setActive(-1);
                  inputRef.current?.focus();
                }
              }}
            />
          </span>
        )}
      </div>
      {visible && (
        <div className={styles.panel} onMouseDown={(e) => e.preventDefault()}>
          <div className={styles.summary} data-testid="fc-metric-filter-summary">
            {describeFilter(result, local)}
          </div>
          {result.error && (
            <div className={styles.error} data-testid="fc-metric-filter-error">
              {t('Invalid regex: {error}', { error: result.error })}
            </div>
          )}
          <div ref={listRef} id={listId} role="listbox" aria-label={`Matches: ${label}`} className={styles.list}>
            {shown.map((s, i) => (
              <div
                key={`${s.value}|${s.description ?? ''}|${i}`}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                aria-label={s.description ? `${s.value} (${s.description})` : s.value}
                data-index={i}
                className={cx(styles.option, i === active && styles.active)}
                title={s.ruleMatch ? t('The rule applies to this series') : t('Click to use this name')}
                onMouseMove={(e) => {
                  if (e.clientX === pointer.current.x && e.clientY === pointer.current.y) {
                    return;
                  }
                  pointer.current = { x: e.clientX, y: e.clientY };
                  if (i !== active) {
                    setActive(i);
                  }
                }}
                onClick={() => pick(s.value)}
              >
                <span className={styles.check}>{s.ruleMatch ? <Icon name="check" size="sm" /> : null}</span>
                <span className={styles.value}>{s.value}</span>
                {s.description && <span className={styles.desc}>{s.description}</span>}
              </div>
            ))}
            {result.items.length > shown.length && (
              <div className={styles.more}>{t('{n} more: refine the filter', { n: result.items.length - shown.length })}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface PickerProps<T extends string | number> {
  value: T;
  options: Array<{ text: string; value: T }>;
  /** texts of the options are data (names of metrics...): not translated */
  raw?: boolean;
  onChange: (value: T) => void;
  width?: number;
  'aria-label'?: string;
}

/** Fixed list selector */
export function Picker<T extends string | number>({ value, options, onChange, width, raw, ...rest }: PickerProps<T>) {
  const opts: Array<ComboboxOption<T>> = options.map((o) => ({ label: raw ? o.text : t(o.text.trim()), value: o.value }));
  const [fullText, setFullText] = useState<string | null>(null);
  return (
    // the whole text of the selected option appears (title) when it does not fit in the box
    <span style={{ display: 'inline-flex' }} title={fieldTitle(fullText)} onMouseEnter={(e) => setFullText(overflowText(e.currentTarget))}>
      <Combobox<T>
        options={opts}
        value={value}
        width={width ?? 20}
        aria-label={rest['aria-label']}
        onChange={(o: ComboboxOption<T>) => onChange(o.value)}
      />
    </span>
  );
}

export const SectionTitle: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => {
  const styles = useStyles2(getCommonStyles);
  return (
    <div className={styles.sectionTitle}>
      <span>{t(title)}</span>
      {children}
    </div>
  );
};

export const Row: React.FC<{ label?: string; children: React.ReactNode; title?: string }> = ({ label, children, title }) => {
  const styles = useStyles2(getCommonStyles);
  return (
    <div className={styles.row} title={title !== undefined ? t(title) : undefined}>
      {label !== undefined && <span className={styles.label}>{t(label)}</span>}
      {children}
    </div>
  );
};

/** Language of the plugin interface (saved in this browser) */
export const LanguagePicker: React.FC = () => {
  const lang = useLang();
  const styles = useStyles2(getCommonStyles);
  return (
    <div className={styles.row} data-testid="fc-language" title={t('Language of the plugin options and messages (saved in this browser)')}>
      <RadioButtonGroup
        size="sm"
        value={lang}
        options={LANGS.map((l) => ({ value: l.value, label: l.label, description: l.description, ariaLabel: l.description }))}
        onChange={(v) => setLang(v ?? getLang())}
      />
    </div>
  );
};
