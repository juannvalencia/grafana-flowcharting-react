# Changelog

## 1.9.1 (2026-12-01)

Primera versión preparada para su publicación abierta.

- Seguridad: los valores de estilo que contienen `;` (por ejemplo, de una variable del dashboard usada en una acción de color) se ignoran; antes podían añadir otras propiedades a la forma, como una imagen externa (auditoría 12, M1).
- Acciones de color: un color no válido ya no se escribe en la forma; se avisa una vez en la consola y la forma conserva o recupera su color original. `none`, `default`, `inherit` y `light-dark(...)` se aceptan sin error (m7). **Cambio de comportamiento** solo para colores no válidos.
- Ventana emergente: Avg y Max se calculan siempre con toda la serie, también con el cursor compartido activo (m1).
- Editor de reglas: cambiar entre acciones de color conserva las variables (`${_color}`) y expresiones; la muestra de color sale vacía cuando el valor es una variable (m3).
- Licencias: `THIRD_PARTY_LICENSES.txt` en el paquete con los textos de los componentes de terceros y lista de `NOTICE` corregida.
- Documentación: README en inglés y español, manual completo en `docs/`, `CONTRIBUTING.md` y `SECURITY.md`. Autor de la migración en `plugin.json` (reiniciar Grafana) y capturas nuevas.
- Sin cambios en las opciones guardadas.

*First version prepared for open publication. Security: style values containing `;` (e.g. from a dashboard variable used in a color action) are ignored; they could add other properties to the shape, such as an external image (audit 12, M1). Color actions: an invalid color is no longer written to the shape; there is one console warning and the shape keeps or gets back its original color; `none`, `default`, `inherit` and `light-dark(...)` are accepted without errors (m7; behavior change only for invalid colors). Tooltip: Avg and Max always use the whole series, also with the shared crosshair (m1). Rules editor: changing between color actions keeps variables (`${_color}`) and expressions; the color swatch is empty when the value is a variable (m3). Licenses: `THIRD_PARTY_LICENSES.txt` in the package and corrected list in `NOTICE`. Documentation: README in English and Spanish, full manual in `docs/`, `CONTRIBUTING.md` and `SECURITY.md`; author of the migration in `plugin.json` (restart Grafana) and new screenshots. Saved options unchanged.*

## 1.9.0 (2026-11-16)

Facilidad de uso:
- Reglas: plantillas en la flecha de "Add Rule" (Status: color de relleno por umbrales; Value: el texto de la forma muestra el valor; Flow: flujo animado en una flecha).
- "Create rule for this shape" en el aviso que aparece al hacer clic en una forma; si el texto de la forma es un host recibido, la regla toma ese host.
- "Generate rules from hosts": una regla de estado por cada host recibido cuyo nombre coincide con el texto o el id de una forma y que no tiene regla.
- Diagnóstico bajo el nombre de cada regla: número de formas a las que se aplica y nivel actual (aviso si no coincide ninguna).
- Barra de vista en el diagrama (zoom +, −, restablecer), visible al pasar el ratón; oculta con el mapa de fondo y durante "Edit in panel".
- Flowchart → "Import from FlowCharting 0.9.0": convierte el JSON pegado de un panel antiguo y, tras confirmar, sustituye reglas y diagrama.
- Mapa sin SQL: tabla "Locations (host;lat;lon)" en las opciones y coordenadas desde las propiedades `lat`/`lon` de la forma (Editar datos de draw.io). Campos nuevos del modelo: `map.locations`, `map.latProperty`, `map.lonProperty` (con valores por defecto; los dashboards existentes no cambian salvo formas que ya tuvieran `lat`/`lon`).
- Erratas de etiquetas (los valores guardados no cambian): "Animate flow", "frequency", "formatted", "Collapse/Expand".
- `plugin.json`: la descripción indica Grafana 13 (coherente con `grafanaDependency`); capturas para la página del plugin.
- README: inicio rápido; un único README (se elimina la copia `src/README.md`; el build copia el de la raíz). Dashboard de ejemplo en `provisioning/` y `docker-compose.yaml` con el ID de este plugin (sin probar con Docker).

*Usability: rule templates (Status, Value, Flow); "Create rule for this shape"; "Generate rules from hosts"; per-rule diagnostics (shapes matched and level); view toolbar (zoom in/out/reset); import of FlowCharting 0.9.0 panel JSON; map coordinates without SQL (pasted host;lat;lon table and `lat`/`lon` shape properties; new fields `map.locations`, `map.latProperty`, `map.lonProperty`); label typos fixed (stored values unchanged); `plugin.json` description says Grafana 13 and has screenshots; quick start; single README; sample provisioned dashboard (untested with Docker).*

## 1.8.7 (2026-11-01)

- Rangos largos (por ejemplo 7 días): al mover el ratón sobre el panel, la búsqueda del valor en cada serie ya no copia la serie entera (antes cada movimiento recorría todos los puntos de todas las series; medido con 100 series de 10.080 puntos: de ~20 ms a ~0,2 ms por movimiento). Procesar los datos recibidos copia una vez menos cada serie (~20 % menos en esa medición; la consulta al origen de datos no cambia).
- Las gráficas de las ventanas emergentes limitan los puntos dibujados a unos 400 conservando máximos y mínimos de cada tramo; Avg, Max y el resto de estadísticas se siguen calculando con todos los puntos.
- Pruebas: reducción de puntos (conserva picos y orden), series cortas sin cambios y estadísticas/búsqueda con el ratón en una serie de 7 días; `findByTime` adaptada. Sin cambios en lo que se guarda.

*Long ranges (e.g. 7 days): while the pointer moves over the panel, the value lookup no longer copies each whole series (measured with 100 series of 10,080 points: ~20 ms to ~0.2 ms per movement). Processing received data copies each series once less (~20% less in that measurement; the query to the data source is unchanged). Tooltip graphs draw at most about 400 points keeping the highest and lowest of each section; Avg, Max and the other statistics still use all points. Tests added; saved options unchanged.*

## 1.8.6 (2026-11-01)

- Ventana emergente de las formas: se quita la pastilla «Level n · …» (el nombre del nivel se deducía del número y podía ser erróneo: el nivel 0 no es siempre «OK»). Las líneas de umbral muestran solo su valor, con el color del nivel.
- Las etiquetas de los umbrales ya no se montan unas sobre otras ni sobre la gráfica (contorno del color del fondo y colocación en el primer sitio libre).
- Umbrales lejos de los datos: antes no se veían; ahora aparecen como flecha (▲ arriba / ▼ abajo) con su valor en el borde de la gráfica. El eje solo se amplía para los umbrales cercanos (hasta un cuarto del rango de los datos) y con menos margen, para no desaprovechar espacio.
- Pruebas: e2e con umbrales cercanos y lejanos y comprobación de que las etiquetas no se solapan; unitarias de `getAxisRange` ajustadas. Sin cambios en lo que se guarda.

*Shape pop-up: the "Level n · …" pill is removed (the level name was derived from the number and could be wrong: level 0 is not always "OK"). Threshold lines show only their value, in the level color. Threshold labels no longer overlap each other or the graph (background-colored outline, first free place). Thresholds far from the data used to be invisible; now they show as an arrow (▲ top / ▼ bottom) with their value at the edge of the graph. The axis is widened only for close thresholds (up to a quarter of the data range) and with less margin, to avoid wasted space. Tests: e2e with close and far thresholds and a no-overlap check; `getAxisRange` unit tests adjusted. Saved options unchanged.*

## 1.8.5 (2026-11-01)

- Nueva ventana emergente de las formas: punto de estado y nombre en negrita, valor grande con el color del estado y etiqueta de nivel (por ejemplo "Level 2 · Critical"), host, gráfica más alta (110 px) con las líneas discontinuas de los umbrales de la regla y su nombre (por ejemplo "Critical 80%"), eje con tres horas (inicio, mitad, fin) y pie con "Avg · Max" y la fecha. El eje de la gráfica se amplía para que se vean los umbrales cercanos a los datos; los límites que fije el usuario siguen mandando. Con varias métricas la fecha se muestra una vez al final. Textos nuevos traducidos a ES/FR/PT. Sin cambios en lo que se guarda.
- Pruebas: unitarias de las funciones del tooltip y e2e actualizado (valor, nivel, líneas de umbral, altura de la gráfica).

*New shape pop-up: state dot and bold name, large value in the state color with a level pill (e.g. "Level 2 · Critical"), host, taller graph (110 px) with dashed lines for the rule thresholds and their names (e.g. "Critical 80%"), a three-time axis (start, middle, end) and a footer with "Avg · Max" and the date. The graph axis is widened so thresholds close to the data are visible; limits set by the user still win. With several metrics the date is shown once at the end. New texts translated to ES/FR/PT. Saved options unchanged. Tests: unit tests for the tooltip helpers and updated e2e.*

## 1.8.4 (2026-11-01)

- Resaltado: al pasar el ratón por un mapeo solo se marcan los objetos de ese mapeo (antes se marcaban también todos los de la regla); al volver a la regla se marcan los de la regla. El resaltado respeta el interruptor "Regular expression" (antes un patrón con el interruptor desactivado se tomaba siempre como expresión regular).
- Los campos cuyo texto no cabe (campos de texto de los mapeos, "Apply to metrics", listas desplegables) muestran el texto completo al dejar el ratón encima; el título de la regla también.
- Nuevas pruebas e2e (con control negativo) y unitaria. Sin cambios en lo que se guarda.

*Highlighting: hovering a mapping marks only the objects of that mapping (before, those of the whole rule were marked too); back on the rule, the rule's objects are marked. It honours the "Regular expression" switch (before, a pattern with the switch off was always read as a regex). Fields whose text does not fit (text fields of the mappings, "Apply to metrics", drop-down lists) show the whole text when the pointer rests on them; the rule title too. New e2e tests (with a negative control) and a unit test. Saved options unchanged.*

## 1.8.3 (2026-11-01)

- Event/Animation Mappings: nuevas acciones "Shape : Change fill color", "Shape : Change border/line color" y "Label : Change font color", con el selector de colores de Grafana junto al valor (que admite también un color escrito o `${_color}`). Usan el estado de color de la forma (color original restaurado, gana el nivel más alto). Nuevas pruebas unitarias y e2e. Sin cambios en el resto de lo guardado.

*Event/Animation Mappings: new actions "Shape : Change fill color", "Shape : Change border/line color" and "Label : Change font color", with the Grafana color picker next to the value (which also accepts a typed color or `${_color}`). They use the color state of the shape (original color restored, highest level wins). New unit and e2e tests.*

## 1.8.2 (2026-11-01)

Correcciones de la auditoría 11 (aprobada con observaciones) sobre los cambios 1.6.6 a 1.8.1:
- M1: el ojo «Disable this metric» de las métricas 2…n no se conservaba (la normalización lo ponía a falso), y una métrica 1 desactivada se reactivaba al moverla. Ahora se conserva y la métrica no se evalúa.
- m1: el botón «Add» de Value Mappings no se traducía.
- m2: Espacio con el foco en un control del editor (encabezado plegable, enlace, interruptor...) y el puntero sobre el diagrama activaba también el desplazamiento.
- i1: al quitar métricas hasta dejar una, los mapeos asignados a la métrica 1 vuelven a «todas las métricas».
- Pruebas: unitarias de ida y vuelta por las opciones guardadas y e2e del botón y de Espacio (con control positivo).

*Audit 11 fixes (approved with observations): disabling metrics 2…n was lost on normalization and a disabled metric 1 was re-enabled when moved (fixed); Value Mappings "Add" button translated; SPACE with the focus on an editor control and the pointer over the diagram no longer pans; when one metric is left, its mappings apply to all metrics. New unit and e2e tests.*

## 1.8.1 (2026-11-01)

- Botón para duplicar cada mapeo (Color/Tooltip, Label/Text, Link y Event/Animation): la copia se inserta justo debajo del original, con los mismos valores. Nueva prueba e2e. Sin cambios en lo que se guarda.

*Button to duplicate each mapping (Color/Tooltip, Label/Text, Link and Event/Animation): the copy is inserted just below the original with the same values. New e2e test. Saved options unchanged.*

## 1.8.0 (2026-11-01)

Idiomas y secciones de mapeos:
- Botones ES / EN / FR / PT al principio de la categoría "Flowchart": interfaz del plugin (editores, listas, avisos y mensajes del panel) en español, inglés, francés o portugués. La elección se guarda en el navegador; por defecto, el idioma del usuario de Grafana si es uno de esos, si no inglés. Módulo propio `src/i18n/` sin dependencias nuevas; la prueba `i18n.test.ts` comprueba que todos los textos tienen traducción.
- Las secciones Color/Tooltip, Label/Text, Link y Event/Animation de cada regla se pliegan (plegadas por defecto, con el número de mapeos), con "Add" en la cabecera y un icono (i) con una explicación breve al pasar el ratón. Se abren solas al hacer clic en una forma con mapeos en ellas.
- Sin cambios en lo que se guarda.

*Languages and mapping sections: ES / EN / FR / PT buttons at the top of the "Flowchart" category: plugin interface (editors, lists, notices and panel messages) in Spanish, English, French or Portuguese, saved in the browser; default: language of the Grafana user when supported, otherwise English. Own `src/i18n/` module without new dependencies; `i18n.test.ts` checks every text has a translation. The Color/Tooltip, Label/Text, Link and Event/Animation sections of each rule collapse (collapsed by default, with the number of mappings), with "Add" in the header and an (i) icon with a short explanation on hover; they open by themselves when a shape with mappings in them is clicked. Saved options unchanged.*

## 1.7.1 (2026-10-31)

Reglas de una forma:
- Al hacer clic en una forma del diagrama (editor de panel), el editor "Rules" abre las reglas que se le aplican y cierra las demás, se desplaza hasta el mapeo que coincide con la forma (resaltado) e indica "Shape [id]: rules N (nombre)". Si ninguna regla la afecta lo indica y no cierra nada. Un nuevo clic en la misma forma vuelve a abrir su regla.
- No actúa durante "Edit in panel" ni con "Select the object in the graph". Sin cambios en lo que se guarda.
- Nueva prueba e2e.

*Rules of a shape: clicking a shape in the diagram (panel editor) makes the "Rules" editor open the rules that apply to it and close the others, scroll to the mapping that matches the shape (highlighted) and show "Shape [id]: rules N (name)". If no rule applies it says so and closes nothing. Clicking the same shape again reopens its rule. It does not act during "Edit in panel" or with "Select the object in the graph". Saved options unchanged. New e2e test.*

## 1.7.0 (2026-10-31)

Varias métricas por regla:
- Botón "Add metric" en cada regla. Cada métrica tiene su propia configuración: tipo, "Apply to metrics", Host, tabla/columna, agregación, tipo de valor, unidad, decimales, formato de fecha, umbrales y colores (invertir, degradado, icono), tooltip y gráfica, y mapeos de valores/rangos.
- Los mapeos de la regla (Color/Tooltip, Label/Text, Link, Event/Animation) son comunes y, con varias métricas, tienen un selector "Metric" ("All metrics" o una métrica). Cada métrica se evalúa como una regla aparte sobre las mismas formas; gana el nivel más alto.
- Métricas plegables con resultado propio; desactivar, duplicar, mover y quitar (sus mapeos pasan a "All metrics"). Con una métrica el editor no cambia.
- Modelo guardado: la métrica 1 sigue en la raíz de la regla (formato 0.9.0); nuevas propiedades `metrics` y `disabled` en la regla y `metric` en cada mapeo (0 = todas). Los dashboards existentes se cargan sin cambios.
- Nuevas pruebas `ruleMetrics.test.ts` y e2e de varias métricas.

*Several metrics per rule: "Add metric" button; each metric has its own type, pattern, host, table/column, aggregation, value type, unit, decimals, date format, thresholds and colors (invert, gradient, icon), tooltip and graph, and value/range mappings. Rule mappings (color/tooltip, text, link, event/animation) are shared and, with several metrics, have a "Metric" selector (all metrics or one). Each metric is evaluated as a separate rule on the same shapes; the highest level wins. Collapsible metrics with their own result; disable, duplicate, move, remove (its mappings change to all metrics). Single-metric editor unchanged. Saved model: metric 1 stays at the root of the rule (0.9.0 format); new `metrics` and `disabled` rule properties and `metric` on each mapping (0 = all). Existing dashboards load unchanged. New tests `ruleMetrics.test.ts` and an e2e test.*

## 1.6.7 (2026-10-31)

"Apply to metrics" (reglas de tipo Series):
- La lista de series se puede recorrer con la rueda del ratón (altura máxima y barra de desplazamiento) y con el teclado: flechas, Re Pág / Av Pág, Enter elige, Esc cierra la lista sin salir del editor.
- Filtro en vivo mientras se escribe: texto normal (nombre o etiquetas que lo contienen), expresión regular `/.../flags` (exactamente las series de la regla) y expresión sin cerrar (vista previa). Las series a las que se aplica la regla van primero, marcadas, con un resumen y aviso de expresión inválida.
- El botón de flecha sigue mostrando todas las series. No cambia lo que se guarda ni cómo la regla compara los nombres (`utils.matchString`, como en 0.9.0).
- Nuevas pruebas `metricFilter.test.ts` y e2e con 80 series (`harness/fixtures/zabbix-many.json`).

*"Apply to metrics" (Series rules): the series list scrolls with the mouse wheel and the keyboard (arrows, Page Up/Down, Enter picks, Esc closes the list without leaving the editor); live filter while typing by plain text (name or labels), `/.../flags` regex (exactly the series of the rule) or a regex not yet closed (preview); series the rule applies to come first, marked, with a summary and invalid-regex notice. The arrow button still lists every series. Saved options and rule matching (0.9.0 `utils.matchString`) are unchanged. New tests `metricFilter.test.ts` and an e2e test with 80 series.*

## 1.6.6 (2026-10-31)

Zoom y desplazamiento de la vista:
- En el editor de panel y en "ver panel", la rueda del ratón hace zoom sin Ctrl (centrado en el cursor). En el dashboard sigue siendo Ctrl/Alt+rueda.
- Con la barra espaciadora pulsada y el puntero sobre el diagrama, arrastrar con el ratón desplaza la vista (como en Photoshop). Durante el arrastre no se seleccionan ni mueven formas; no actúa con foco en campos de texto, con el mapa de fondo activo ni durante la edición de un texto. Esc restablece la vista.
- Nueva prueba `graphPan.test.ts`.

*View zoom and pan: in the panel editor and "view panel" the wheel zooms without Ctrl (still Ctrl/Alt+wheel in the dashboard); SPACE + drag pans the view like Photoshop, without selecting or moving shapes; inactive in text fields, with the map background on and while editing a text; Esc resets the view. New test `graphPan.test.ts`.*

## 1.6.5 (2026-10-28)

Correcciones menores de la auditoría 10 (aprobada):
- Durante "Edit in panel" el mapa tampoco cambia de tamaño (se ajusta al terminar), para que las formas no se desplacen respecto a sus hosts.
- Los avisos de edición se muestran arriba como aviso informativo que no bloquea el ratón, y los errores del mapa tienen prioridad.
- Atribución XYZ: se conservan las entidades (`&copy;` → ©) y se quitan las etiquetas HTML.
- Texto del aviso de cancelación más preciso.

*Audit 10 minor fixes (approved): map size frozen during "Edit in panel"; edit notices shown as a non-blocking warning; XYZ attribution keeps entities and drops tags; clearer cancellation notice.*

## 1.6.4 (2026-10-28)

Correcciones de la auditoría 9:
- Mapa: durante "Edit in panel" el mapa queda bloqueado (sin zoom ni desplazamiento) y el desplazamiento guardado de una forma se calcula con la vista del inicio de la edición. Antes, hacer zoom o cambiar el tamaño del panel mientras se editaba guardaba un desplazamiento equivocado.
- Seguridad: la atribución de las teselas XYZ se escapa (OpenLayers la mostraba como HTML).
- Edición en el panel: los textos con variables `[[var]]` no se pueden editar (igual que `$var`).
- Edición en el panel: aviso cuando no se guardan cambios de flechas conectadas por el mapa o cuando la edición se cancela por recargar el diagrama.
- Reglas: el aviso en rojo de "Uses N series" solo aparece si las series son de varios hosts.
- Mapa: un error tardío de una sesión de Google ya no se muestra tras cambiar de proveedor.

*Audit 9 fixes: map frozen during "Edit in panel" with offsets computed against the view at the start of the edition; XYZ attribution escaped; `[[var]]` labels not editable; notices for unsaved edge changes and cancelled editions; red "Uses N series" warning only for several hosts; late Google session errors ignored after changing provider.*

## 1.6.3 (2026-10-25)

- Tooltip: se muestra el host de cada serie (etiqueta `host`) junto al nombre de la métrica.
- Tooltip: la gráfica se vuelve a dibujar con el ancho final del tooltip y el tooltip ya no usa la clase antigua `graph-tooltip` de Grafana (centraba el contenido).
- *Tooltip: the host of each series (`host` label) is shown with the metric name.*
- *Tooltip: the graph is drawn again at the final width of the tooltip, and the tooltip no longer uses Grafana's legacy `graph-tooltip` class (it centered the content).*

## 1.6.2 (2026-10-25)

- Reglas de series: campo "Host" (con la lista de hosts recibidos) para usar solo las series de ese host, sin depender de que el nombre de la regla coincida con el host. Sustituye al interruptor "Only this host", que no aparecía cuando el nombre no coincidía.
- Debajo de "Apply to metrics" se indica cuántas series usa la regla y de qué hosts (en rojo si son de varios hosts sin Host elegido).
- Mapa en modo "Rule name": si la regla tiene Host, la ubicación se toma de ese host.
- *Series rules: "Host" field (with the list of received hosts) to use only the series of that host, without the rule name having to be the host. Replaces the "Only this host" switch, which was not shown when the name did not match.*
- *Under "Apply to metrics" the editor shows how many series the rule uses and from which hosts (red when several hosts and no Host chosen).*
- *Map in "Rule name" mode: if the rule has a Host, the location is taken from that host.*

## 1.6.1 (2026-10-25)

- Reglas: interruptor "Only this host" (visible cuando el nombre de la regla es un host): la regla solo usa las series de ese host aunque otros hosts tengan series con el mismo nombre.
- *Rules: "Only this host" switch (shown when the rule name is a host): the rule only uses the series of that host even if other hosts have series with the same name.*

## 1.6.0 (2026-10-25)

- Nuevo evento "Arrow : Anime flow both ways (double line)": dos líneas paralelas con el flujo animado en sentidos opuestos.
- Gráfica del tooltip a todo el ancho, con altura fija y línea fina (antes 4 px); se muestra el nombre de la serie bajo la etiqueta.
- *New event "Arrow : Anime flow both ways (double line)": two parallel lines with the flow animated in opposite directions.*
- *Tooltip graph uses the whole width, with a fixed height and a thin line (4 px before); the series name is shown under the label.*

## 1.5.0 (2026-10-25)

- Reglas cuyo nombre es un host (etiqueta `host` de las series): la lista de "Apply to metrics" muestra solo las series de ese host, con "Show all hosts" para ver todas.
- *Rules named like a host (`host` label of the series): the "Apply to metrics" list shows only the series of that host, with "Show all hosts" to see them all.*

## 1.4.0 (2026-10-25)

- Mapa: opción "Host of a shape" para tomar el nombre del host de cada forma de su texto, su id, una propiedad de la forma (Editar datos de draw.io, `host` por defecto) o el nombre de la regla que se le aplica. Con la regla o la propiedad, el texto de la forma es libre.
- *Map: "Host of a shape" option to read the host name of each shape from its text, its id, a shape property (draw.io Edit Data, `host` by default) or the name of the rule applied to it. With the rule or the property, the text of the shape is free.*

## 1.3.1 (2026-10-25)

- Mapa: las formas de los hosts se pueden mover con "Edit in panel"; se guarda su desplazamiento respecto al host ("Reset positions" lo quita). Antes volvían a su coordenada al guardar.
- Mapa: las flechas que terminan encima de una forma sin estar conectadas se conectan a ella, y las flechas entre hosts se dibujan rectas, para que no se queden descolocadas al mover el mapa.
- *Map: host shapes can be moved with "Edit in panel"; their offset from the host is saved ("Reset positions" removes it). Before, they went back to their coordinates when saving.*
- *Map: edges ending over a shape without being connected are connected to it, and edges between hosts are drawn straight, so they no longer stay behind when the map moves.*

## 1.3.0 (2026-10-25)

- Mapa de fondo (Flowchart → "Map background"): OpenStreetMap, Google Maps (Map Tiles API) o teselas XYZ. Las formas cuyo texto o id es un host se colocan en sus coordenadas, leídas de una consulta con columnas host/latitud/longitud, y siguen al mapa al moverlo o hacer zoom.
- *Map background (Flowchart → "Map background"): OpenStreetMap, Google Maps (Map Tiles API) or XYZ tiles. Shapes whose text or id is a host are placed at its coordinates, read from a query with host/latitude/longitude columns, and follow the map when it is moved or zoomed.*

## 1.2.0 (2026-10-25)

- Edición del diagrama en el panel (Flowchart → "Edit in panel"): mover y redimensionar formas, mover puntos de flechas y editar textos con doble clic, con deshacer/rehacer. Las reglas se pausan mientras se edita; "Save" guarda en el XML solo posiciones, tamaños y textos cambiados.
- *Diagram editing in the panel (Flowchart → "Edit in panel"): move and resize shapes, move edge points and edit texts with a double click, with undo/redo. Rules are paused while editing; "Save" writes into the XML only the changed positions, sizes and texts.*

## 1.1.0 (2026-10-25)

- Imagen de fondo del panel (Flowchart → Display → "Bg Image"): por URL o subiendo un archivo, con ajuste (Cover, Contain, Stretch, Tile) y opacidad.
- *Panel background image (Flowchart → Display → "Bg Image"): from a URL or an uploaded file, with fit (Cover, Contain, Stretch, Tile) and opacity.*
- README en español e inglés, con historial de versiones. / *README in Spanish and English, with version history.*

## 1.0.0 (2026-10-25)

Primera versión de **FlowCharting React** (`flowcharting-react-panel`). Fork de [FlowCharting 0.9.0](https://github.com/algenty/grafana-flowcharting/releases/tag/0.9.0) de Arnaud GENTY, migrado de AngularJS a React para Grafana 13. Nuevo ID de plugin: no sustituye ni carga los paneles del plugin original.

*First release of **FlowCharting React**. Fork of Arnaud GENTY's FlowCharting 0.9.0, migrated from AngularJS to React for Grafana 13. New plugin ID: it does not replace or load the panels of the original plugin.*
