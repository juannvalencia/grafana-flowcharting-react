import type { PanelModel } from '@grafana/data';
import type { FlowchartingOptions } from './types';
import { normalizeFlowchartHandlerData, getDefaultFlowchartData } from './core/flowchart';
import { normalizeRulesHandlerData, getDefaultRuleData } from './core/rules';

export const DATA_VERSION = '1.0.0';

export function getDefaultOptions(): FlowchartingOptions {
  const rule = getDefaultRuleData();
  rule.pattern = '.*';
  return {
    version: DATA_VERSION,
    rulesData: { rulesData: [rule] },
    flowchartsData: { flowcharts: [getDefaultFlowchartData()] },
  };
}

function isObject(v: any): v is Record<string, any> {
  return v !== null && typeof v === 'object';
}

/**
 * Converts the options of any version into the current model.
 * - Angular 0.x panels: properties at the root of the panel (rulesData, flowchartsData,
 *   and for very old versions styles / flowchart). Grafana copies them on the panel object
 *   given to the migration handler (dashboard schema v1 and v2).
 * - React panels: panel.options.
 */
export function migrateOptions(panel: PanelModel<Partial<FlowchartingOptions>> & Record<string, any>): FlowchartingOptions {
  try {
    const options: Record<string, any> = isObject(panel.options) ? { ...panel.options } : {};
    // schema v2 conversion keeps the angular options here when they are not spread on the panel
    const angularMigration = isObject(options.__angularMigration) ? options.__angularMigration : undefined;
    delete options.__angularMigration;
    const legacy: Record<string, any> = {
      ...(angularMigration && isObject(angularMigration.originalOptions) ? angularMigration.originalOptions : {}),
    };
    ['rulesData', 'flowchartsData', 'styles', 'flowchart', 'version', 'newFlag'].forEach((k) => {
      if (panel[k] !== undefined) {
        legacy[k] = panel[k];
      }
    });

    let rulesSource: any = options.rulesData;
    let flowchartsSource: any = options.flowchartsData;

    if (rulesSource === undefined) {
      if (legacy.rulesData !== undefined) {
        rulesSource = legacy.rulesData;
      } else if (legacy.version === undefined && legacy.styles !== undefined) {
        // < 0.4.0
        rulesSource = legacy.styles;
      }
    }
    if (flowchartsSource === undefined) {
      if (legacy.flowchartsData !== undefined) {
        flowchartsSource = legacy.flowchartsData;
      } else if (legacy.version === undefined && legacy.flowchart !== undefined) {
        // < 0.4.0
        flowchartsSource = [legacy.flowchart];
      }
    }

    const hasAnything = rulesSource !== undefined || flowchartsSource !== undefined;
    if (!hasAnything) {
      // new panel (or nothing recoverable): defaults are applied by Grafana
      return { ...getDefaultOptions(), ...(options as any), version: DATA_VERSION };
    }

    const rulesData = normalizeRulesHandlerData(rulesSource);
    const flowchartsData = normalizeFlowchartHandlerData(flowchartsSource);
    if (flowchartsData.flowcharts.length === 0) {
      flowchartsData.flowcharts.push(getDefaultFlowchartData());
    }
    return { version: DATA_VERSION, rulesData, flowchartsData };
  } catch (error) {
    console.error('FlowCharting: migration failed, using defaults', error);
    return getDefaultOptions();
  }
}

export const migrationHandler = (panel: PanelModel<Partial<FlowchartingOptions>>): FlowchartingOptions =>
  migrateOptions(panel as any);

/** Always run the handler for panels saved by the Angular plugin (pluginVersion may be absent or equal) */
export const shouldMigrate = (panel: PanelModel<Partial<FlowchartingOptions>> & Record<string, any>): boolean => {
  const o: any = panel.options;
  if (!o || o.rulesData === undefined || o.flowchartsData === undefined) {
    return true;
  }
  return isObject(o.__angularMigration);
};

/** English messages of parseImportedPanel (the UI translates them with t()) */
export const IMPORT_ERRORS = {
  empty: 'Paste the panel JSON first',
  invalid: 'The text is not valid JSON',
  notObject: 'The JSON must be the panel object (or its options)',
  nothing: 'No FlowCharting data found (rulesData / flowchartsData)',
} as const;

/**
 * Parses the JSON of a panel of FlowCharting 0.9.0 (whole panel object of the dashboard, or only its
 * options) and converts it with migrateOptions. The text is only parsed as data, never evaluated.
 */
export function parseImportedPanel(text: string): { options: FlowchartingOptions } | { error: string } {
  if (typeof text !== 'string' || text.trim() === '') {
    return { error: IMPORT_ERRORS.empty };
  }
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { error: IMPORT_ERRORS.invalid };
  }
  if (!isObject(parsed) || Array.isArray(parsed)) {
    return { error: IMPORT_ERRORS.notObject };
  }
  const keys = ['rulesData', 'flowchartsData', 'styles', 'flowchart'];
  const opts = isObject(parsed.options) ? parsed.options : {};
  const recognised =
    keys.some((k) => parsed[k] !== undefined && parsed[k] !== null) ||
    opts.rulesData !== undefined ||
    opts.flowchartsData !== undefined ||
    isObject(opts.__angularMigration);
  if (!recognised) {
    return { error: IMPORT_ERRORS.nothing };
  }
  const options = migrateOptions(parsed as any);
  return { options };
}
