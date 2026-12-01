import React, { useMemo, useState } from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2, StandardEditorProps } from '@grafana/data';
import { Button, Icon, InlineSwitch, Input, Tooltip, useStyles2 } from '@grafana/ui';
import type { FlowchartingOptions, TFlowchartHandlerData } from '../types';
import { normalizeFlowchartHandlerData, renameCellIds } from '../core/flowchart';
import { log } from '../core/globals';
import { getCommonStyles, Row, SectionTitle, useController } from './common';
import { t, useLang } from '../i18n';

type Props = StandardEditorProps<TFlowchartHandlerData, any, FlowchartingOptions>;

const getStyles = (theme: GrafanaTheme2) => ({
  table: css({
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: theme.typography.bodySmall.fontSize,
    'th, td': {
      border: `1px solid ${theme.colors.border.weak}`,
      padding: theme.spacing(0.25, 0.5),
      textAlign: 'left',
      verticalAlign: 'middle',
    },
    th: {
      background: theme.colors.background.secondary,
      fontWeight: theme.typography.fontWeightMedium,
    },
    'tbody tr:hover': {
      background: theme.colors.action.hover,
    },
  }),
  scroll: css({
    maxHeight: 360,
    overflow: 'auto',
    marginBottom: theme.spacing(1),
  }),
  edited: css({
    color: theme.colors.primary.text,
    fontWeight: theme.typography.fontWeightMedium,
  }),
  label: css({
    maxWidth: 160,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  }),
});

function stripHtml(text: any): string {
  if (text === null || text === undefined) {
    return '';
  }
  // DOMParser documents are inert: no image loads nor event handlers
  const doc = new DOMParser().parseFromString(String(text), 'text/html');
  return doc.body ? doc.body.textContent || '' : '';
}

export const InspectEditor: React.FC<Props> = ({ value, onChange, context }) => {
  useLang();
  const styles = useStyles2(getStyles);
  const common = useStyles2(getCommonStyles);
  const controller = useController(context);
  const [enabled, setEnabled] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [renames, setRenames] = useState<Record<string, string>>({});
  const [debug, setDebug] = useState(log.level <= 1);
  const handlerData = useMemo(() => normalizeFlowchartHandlerData(value), [value]);

  const states = enabled && controller ? controller.getStates() : [];
  const pending = Object.entries(renames).filter(([from, to]) => from !== to && to.length > 0);

  const fc = handlerData.flowcharts[0];
  const canRename = !!fc && fc.type === 'xml' && !fc.download;
  const [renameError, setRenameError] = useState<string | null>(null);

  const apply = () => {
    if (!fc) {
      return;
    }
    try {
      const xml = renameCellIds(fc.xml, pending.map(([from, to]) => ({ from, to })));
      const flowcharts = [...handlerData.flowcharts];
      flowcharts[0] = { ...fc, xml };
      onChange({ flowcharts });
      setRenames({});
      setRenameError(null);
    } catch (error: any) {
      setRenameError(error && error.message ? error.message : String(error));
    }
  };

  return (
    <div data-testid="fc-inspect-editor">
      <SectionTitle title="Graph inspect Id" />
      <Row label="Enable" title="Enable inspect mode to view/modify identity of shapes">
        <InlineSwitch aria-label="Enable inspector" value={enabled} onChange={(e) => setEnabled(e.currentTarget.checked)} />
      </Row>
      {enabled && !controller && <div className={common.muted}>{t('The diagram is not loaded yet.')}</div>}
      {enabled && controller && (
        <>
          <div className={styles.scroll}>
            <table className={styles.table} data-testid="fc-inspect-table">
              <thead>
                <tr>
                  <th>{t('Id')}</th>
                  <th>{t('Text')}</th>
                  <th>{t('Lvl')}</th>
                  <th>{t('Colors')}</th>
                  <th>{t('Tags')}</th>
                </tr>
              </thead>
              <tbody>
                {states.map((state) => {
                  const newId = renames[state.cellId];
                  return (
                    <tr
                      key={state.cellId}
                      onMouseEnter={() => state.highlightCell()}
                      onMouseLeave={() => state.unhighlightCell()}
                    >
                      <td
                        onDoubleClick={() => canRename && setEditing(state.cellId)}
                        title={canRename ? t('Double click to rename') : t('Rename is only available for an XML source stored in the panel')}
                      >
                        {editing === state.cellId ? (
                          <Input
                            autoFocus
                            defaultValue={newId ?? state.cellId}
                            onBlur={(e) => {
                              const v = e.currentTarget.value.trim();
                              setRenames((r) => ({ ...r, [state.cellId]: v }));
                              setEditing(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                (e.currentTarget as HTMLInputElement).blur();
                              }
                              if (e.key === 'Escape') {
                                setEditing(null);
                              }
                            }}
                          />
                        ) : newId && newId !== state.cellId ? (
                          <span className={styles.edited}>{newId}</span>
                        ) : (
                          <span>{state.cellId}</span>
                        )}
                      </td>
                      <td className={styles.label} title={stripHtml(state.getCellProp('value'))}>
                        {stripHtml(state.getCellProp('value'))}
                      </td>
                      <td>{state.getTextLevel()}</td>
                      <td>
                        {(['fontColor', 'fillColor', 'strokeColor'] as const).map((k) => {
                          const c = state.getStatus(k);
                          return c ? (
                            <Tooltip key={k} content={`${k}: ${c}`}>
                              <span className={common.swatch} style={{ backgroundColor: c, marginRight: 2 }} />
                            </Tooltip>
                          ) : null;
                        })}
                      </td>
                      <td>
                        {state.shapeState.isChanged() && <Icon name="palette" title={t('Mapping on color')} />}
                        {state.textState.isChanged() && <Icon name="text-fields" title={t('Mapping on text')} />}
                        {state.linkState.isChanged() && <Icon name="link" title={t('Mapping on link')} />}
                        {state.eventState.isChanged() && <Icon name="play" title={t('Mapping on animation')} />}
                        {state.changed && <Icon name="check-circle" title={t('Mapped and changed')} />}
                        {state.getStatus('tooltip') === true && <Icon name="info-circle" title={t('Tooltip available')} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className={common.row}>
            <Button size="sm" variant="secondary" icon="sync" onClick={() => controller.refreshStates()}>
              {t('Refresh')}
            </Button>
            {pending.length > 0 && (
              <>
                <Button size="sm" variant="primary" icon="save" onClick={apply}>
                  {t('Apply changes ({n})', { n: pending.length })}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setRenames({})}>
                  {t('Discard')}
                </Button>
              </>
            )}
          </div>
          {renameError && <div className={common.error}>{renameError}</div>}
        </>
      )}

      <SectionTitle title="Debug" />
      <Row label="Debug logs (console)">
        <InlineSwitch
          aria-label="Debug logs"
          value={debug}
          onChange={(e) => {
            const on = e.currentTarget.checked;
            log.level = on ? 1 : 2;
            setDebug(on);
          }}
        />
      </Row>

      <SectionTitle title="Anonymize graph to export or to share" />
      <div className={common.muted}>{t('Replaces the labels of the displayed graph by random text (the saved definition is not modified).')}</div>
      <Button size="sm" variant="secondary" icon="eye-slash" disabled={!controller?.isReady()} onClick={() => controller?.anonymize()}>
        {t('Anonymize')}
      </Button>
    </div>
  );
};
