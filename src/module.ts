import { FieldConfigProperty, PanelPlugin } from '@grafana/data';
import type { FlowchartingOptions } from './types';
import { FlowchartPanel } from './components/FlowchartPanel';
import { FlowchartEditor } from './editors/FlowchartEditor';
import { RulesEditor } from './editors/RulesEditor';
import { InspectEditor } from './editors/InspectEditor';
import { isolateField } from './editors/isolateField';
import { getDefaultOptions, migrationHandler, shouldMigrate } from './migration';
import { t } from './i18n';
import 'chartist/dist/chartist.min.css';
import './styles/flowcharting.css';

const defaults = getDefaultOptions();

// created once: the options supplier runs on every render and a new component type would remount the editors
const IsolatedFlowchartEditor = isolateField(FlowchartEditor);
const IsolatedRulesEditor = isolateField(RulesEditor);
const IsolatedInspectEditor = isolateField(InspectEditor);

export const plugin = new PanelPlugin<FlowchartingOptions>(FlowchartPanel)
  .setMigrationHandler(migrationHandler, shouldMigrate)
  // only "Display name" (and overrides): names of the series used by the rules,
  // e.g. ${__field.labels.host}: ${__field.labels.item} for Zabbix
  .useFieldConfig({
    disableStandardOptions: Object.values(FieldConfigProperty).filter((p) => p !== FieldConfigProperty.DisplayName),
  })
  .setPanelOptions((builder) => {
    return builder
      .addCustomEditor({
        id: 'flowchartsData',
        path: 'flowchartsData',
        name: t('Flowchart'),
        description: t('Definition and display options of the diagram'),
        category: [t('Flowchart')],
        editor: IsolatedFlowchartEditor,
        defaultValue: defaults.flowchartsData,
      })
      .addCustomEditor({
        id: 'rulesData',
        path: 'rulesData',
        name: t('Rules'),
        description: t('Map metrics to the shapes of the diagram'),
        category: [t('Mapping')],
        editor: IsolatedRulesEditor,
        defaultValue: defaults.rulesData,
      })
      .addCustomEditor({
        id: 'inspect',
        path: 'flowchartsData',
        name: t('Inspector'),
        description: t('Shapes of the diagram and their current state'),
        category: [t('Inspect')],
        editor: IsolatedInspectEditor,
        defaultValue: defaults.flowchartsData,
      });
  });
