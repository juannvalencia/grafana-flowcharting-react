import React from 'react';
import * as ui from '@grafana/ui';

/**
 * Grafana's options pane renders each custom editor inside a <Field htmlFor={path}>, which shares
 * that id through FieldContext: every Switch/Input/Combobox of the editor would take the same id,
 * and clicking a switch would activate the first control with that id instead of the switch.
 * The editors have many controls, so the context is reset: each control generates its own id.
 */
export function isolateField<P extends object>(Editor: React.ComponentType<P>): React.FC<P> {
  const FieldContext: React.Context<any> | undefined = (ui as any).FieldContext;
  const Isolated: React.FC<P> = (props) =>
    FieldContext ? (
      <FieldContext.Provider value={{}}>
        <Editor {...props} />
      </FieldContext.Provider>
    ) : (
      <Editor {...props} />
    );
  Isolated.displayName = `isolateField(${Editor.displayName || Editor.name || 'Editor'})`;
  return Isolated;
}
