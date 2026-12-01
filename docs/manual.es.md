# FlowCharting React: manual

[English](manual.en.md) · [README](../README.md) · [CHANGELOG](../CHANGELOG.md)

## Instalación (plugin sin firmar)

1. Descomprime `flowcharting-react-panel-<versión>.zip` en el directorio de plugins de Grafana (por defecto `/var/lib/grafana/plugins/`, o el de `paths.plugins` en `grafana.ini`). Debe quedar `.../plugins/flowcharting-react-panel/plugin.json`. Al actualizar, sustituye la carpeta entera.
2. Permite cargar el plugin sin firma en `grafana.ini`:

   ```ini
   [plugins]
   allow_loading_unsigned_plugins = flowcharting-react-panel
   ```

   En Docker: `GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=flowcharting-react-panel`. Si ya hay otros plugins en esa lista, sepáralos con comas.
3. Reinicia Grafana (cualquier cambio en `plugin.json` o en `grafana.ini` requiere reinicio). Tras actualizar, recarga el navegador sin caché (Ctrl+F5).

Requisitos: Grafana 13.x.

Las pestañas "Version history" y "Changelog" de la página del plugin solo aparecen en plugins publicados en grafana.com; el historial está en el [CHANGELOG](../CHANGELOG.md).

## Inicio rápido (Zabbix)

1. Crea un panel **FlowCharting React** y añade las consultas de Zabbix (una o varias series por host; la etiqueta `host` de cada serie es la que usa el panel).
2. Dibuja el diagrama: **Flowchart → Edit Draw** abre draw.io; guarda y vuelve. Pon a cada forma el nombre del host como texto (o como id).
3. Pulsa **Generate rules from hosts** (debajo de las reglas): crea una regla de estado por cada host que coincide con una forma, con el campo Host ya elegido. Si las formas no llevan el nombre del host, haz clic en una forma del diagrama y pulsa **Create rule for this shape**.
4. Ajusta en cada regla los umbrales y colores. La línea bajo el nombre de la regla indica a cuántas formas se aplica y su nivel actual; si dice 0 formas, el patrón de formas no coincide con ninguna.
5. Para empezar desde cero usa la flecha de **Add Rule**: plantillas *Status* (color de relleno por umbrales), *Value* (el texto de la forma muestra el valor) y *Flow* (flujo animado en una flecha).

Zoom y vista: botones +, − y restablecer en la esquina superior derecha del diagrama (al pasar el ratón), además de Ctrl+rueda, Espacio + arrastre y Esc.

Para probarlo sin Zabbix: `docker compose up` en la carpeta del código (tras `npm run build`) arranca Grafana con el dashboard de ejemplo de `provisioning/` (datos de TestData).

### Content Security Policy

Si tienes activado `content_security_policy = true`, la plantilla por defecto de Grafana ya incluye `'unsafe-eval'` en `script-src`. Si la has endurecido, el panel necesita:

- `script-src` con `'self'` (carga `libs/drawio/js/viewer.min.js` del propio plugin) y `'unsafe-eval'` (las expresiones de los valores de eventos/animaciones, como en 0.9.0).
- `connect-src` hacia las URL que uses en "Download source".
- `img-src` hacia las URL de imágenes del diagrama o de "Bg Image".

## Diferencias con FlowCharting 0.9.0

Funcionalidad conservada: diagramas XML (comprimidos o no) y CSV de draw.io, descarga del origen por URL, variables del dashboard en el diagrama y en las reglas, reglas con umbrales numéricos/cadena/fecha, degradado, colores, textos, enlaces, tooltips con gráfica, iconos de estado, eventos/animaciones (forma, rotación, parpadeo, visibilidad, tamaño, opacidad, flechas, flujo animado, etc.), mapeos de valores y rangos, selección de forma haciendo clic en el diagrama, edición en draw.io, inspector y renombrado de IDs, anonimizar, zoom con Ctrl+rueda / doble clic / Esc, crosshair compartido (graph hover).

Cambios:

- **Editor draw.io**: protocolo embed JSON. URL por defecto: `https://embed.diagrams.net`. Formato actual de draw.io (`<mxfile>` sin comprimir) soportado.
- **Temporizadores por panel**: en 0.9.0 eran globales; dos paneles con IDs de forma iguales se cancelaban animaciones.
- **Tablas**: estadísticas calculadas por columna (en 0.9.0 `count` acumulaba columnas anteriores).
- **Consultas con varias series en una sola trama** (una columna de tiempo y varias numéricas, formato "wide"): además de tabla, cada columna numérica se expone como serie con su nombre, para poder usarla en reglas de tipo "Series".
- **Listas de sugerencias** (métricas, tablas, columnas, formas): botón de flecha junto al campo que muestra todos los valores recibidos aunque el campo contenga una expresión regular como `.*`. Bajo "Metrics type" se indica cuántas series y tablas recibe el panel.
- **"Apply to metrics" con filtro en vivo**: al escribir en el campo aparece debajo una lista desplazable (rueda del ratón o flechas, Re Pág / Av Pág, Enter para elegir, Esc para cerrar) con las series que coinciden. Texto normal: series cuyo nombre o etiquetas (host) lo contienen. Expresión regular `/.../` (con o sin opciones como `i`): exactamente las series a las que se aplicará la regla; mientras falta la `/` final se muestra lo que encuentra lo escrito hasta ese momento. Texto con caracteres de expresión regular sin barras (`CPU.*`): la regla lo compara con el nombre completo, como en 0.9.0. Las series a las que se aplica la regla aparecen primero, marcadas con ✓, y una línea indica cuántas son; una expresión inválida se señala en rojo. Lo escrito se guarda al pulsar Enter o salir del campo; la semántica de la regla no cambia.
- **Colores por defecto** (Flowchart → Display → "Default colors"): el visor de 0.9.0 pinta en negro el texto y las líneas sin color explícito y pone fondo blanco a las etiquetas de las conexiones (como draw.io claro). Con "Grafana theme" (por defecto) o "Dark", esos elementos se pintan como en draw.io oscuro: texto y líneas blancos, fondo de etiquetas del color del panel (o del dashboard si el panel es transparente, o el "Bg Color" si está definido). "Light" reproduce los colores de 0.9.0. También se interpretan los colores `default` y `light-dark(claro, oscuro)` que escribe draw.io reciente.
- **Imagen de fondo** (Flowchart → Display → "Bg Image"): URL o archivo subido con "Upload" (se guarda embebido en base64 en el JSON del dashboard; conviene que sea pequeño, a partir de 512 KB se avisa). "Image fit": Cover (cubre y recorta), Contain (imagen completa), Stretch (estira) o Tile (mosaico). "Image opacity" de 0 a 100 afecta solo a la imagen, no a las formas. La URL admite variables del dashboard y tiene que ser accesible desde el navegador de quien vea el panel (y permitida en `img-src` si la CSP está activada). "Bg Color" se pinta encima de la imagen: déjalo vacío para verla. No existe en 0.9.0.
- **Edición en el panel** (Flowchart → "Edit in panel", solo diagramas XML guardados en el panel): permite mover y redimensionar formas, mover los puntos de las flechas y editar el texto con doble clic (clic fuera para terminar), con deshacer/rehacer (Ctrl+Z / Ctrl+Y o los botones de la barra). Mientras se edita, las reglas se pausan y se ve el diagrama original. "Save" escribe en el XML solo las posiciones, tamaños y textos cambiados (nunca los colores o textos que ponen las reglas) y conserva el formato del origen (`<mxfile>`, comprimido o no); "Discard" lo deja como estaba. Los textos que contienen variables (`$...`) no se pueden editar en el panel, para no perder la variable. Crear, borrar, conectar formas y cambiar estilos sigue haciéndose en draw.io. No existe en 0.9.0 (allí, con "Lock" desactivado, se podían mover formas pero no se guardaba).
- **Mapa de fondo** (Flowchart → "Map background"): muestra un mapa detrás del diagrama y coloca cada forma en las coordenadas de su host. El nombre del host de cada forma se toma, según "Host of a shape", de su texto, de su id, de una propiedad de la forma (draw.io: Editar → Editar datos, por defecto `host`) o del **nombre de la regla** que se le aplica; con las dos últimas el texto de la forma es libre y se puede cambiar sin perder la ubicación; las flechas entre esas formas, las reglas y las animaciones funcionan igual. Al mover el mapa o hacer zoom (rueda, también sobre las formas) las formas siguen a sus hosts y mantienen su tamaño. Proveedores: OpenStreetMap, Google Maps (clave de la *Map Tiles API*) o teselas propias XYZ. Las coordenadas salen de una consulta del panel con una fila por host y columnas de host, latitud y longitud (detectadas por nombre: `host`/`name`, `lat`/`latitude`/`location_lat`, `lon`/`lng`/`longitude`/`location_lon`; se admiten como texto y con coma decimal). La vista inicial encuadra todos los hosts, o un centro y zoom fijos ("Use current view" copia la vista actual). Debajo se indica cuántos hosts se han colocado y cuáles no tienen forma. Con "Edit in panel" se pueden mover las formas de los hosts (por ejemplo, varios hosts en la misma ciudad): se guarda su desplazamiento respecto al host y lo mantienen al mover el mapa ("Reset positions" lo quita); el tamaño y el texto se guardan en el diagrama como siempre. Las flechas que en draw.io terminan encima de una forma sin estar conectadas se conectan a ella mientras el mapa está activo, y las flechas entre hosts se dibujan rectas (sin sus puntos intermedios), para que sigan a las formas. No existe en 0.9.0.
- **Zoom y desplazamiento de la vista**: en el editor de panel y en "ver panel" la rueda hace zoom sin Ctrl (en el dashboard sigue siendo Ctrl/Alt+rueda, para no bloquear el scroll de la página). Con la barra espaciadora pulsada y el puntero sobre el diagrama, arrastrar con el ratón desplaza la vista (como en Photoshop); mientras tanto no se seleccionan ni mueven formas. Esc restablece la vista. No se aplica con el mapa de fondo activo (el mapa tiene su propio zoom y desplazamiento). No existe en 0.9.0.
- **Cambiar de color con un evento**: en Event/Animation Mappings, las acciones "Shape : Change fill color", "Shape : Change border/line color" y "Label : Change font color" cambian el color de relleno, del borde (o de la línea de una flecha) o del texto de la forma cuando la métrica está en el nivel elegido ("All": siempre). Al elegirlas aparece el selector de colores de Grafana (paleta y "Custom") junto al valor, que también admite un color escrito (`#rrggbb`, `rgba(...)`) o una variable como `${_color}`. Comparten el estado de color de los mapeos de color: se recupera el color original al salir de ese nivel y, si una forma recibe varios colores, gana el nivel más alto. No existe en 0.9.0.
- **Flujo en ambos sentidos**: evento "Arrow : Animate flow both ways (double line)": la flecha se dibuja como dos líneas paralelas con el flujo animado en sentidos opuestos (comunicación bidireccional). No existe en 0.9.0.
- **Gráfica de los tooltips**: ocupa todo el ancho del tooltip, con altura fija y línea fina; bajo la etiqueta se muestran el host de la serie (etiqueta `host`) y el nombre de la serie (o columna) cuando la etiqueta es otra.
- **Métricas por host en las reglas**: si el nombre de una regla es el nombre de un host (etiqueta `host` de las series, como las de Zabbix), la lista de "Apply to metrics" muestra solo las series de ese host; "Show all hosts" muestra todas. La lista no cambia qué series aplica la regla; para eso está el campo **Host** de la regla (lista de los hosts recibidos): la regla solo usa las series de ese host aunque otros hosts tengan series con el mismo nombre, así el tooltip, el valor y el color son solo de ese host. Debajo se indica cuántas series usa la regla y de qué hosts. Con el mapa en modo "Rule name", si la regla tiene Host se usa ese host para la ubicación.
- **Varias métricas por regla** (botón "Add metric" de la regla): cada métrica tiene su propia configuración completa, igual que una regla de una sola métrica: tipo (series o tabla), "Apply to metrics", Host, tabla y columna, agregación, tipo de valor, unidad, decimales, formato de fecha, umbrales y colores (invertir, degradado, icono de estado), tooltip con su etiqueta y su gráfica, y mapeos de valores o rangos. Los mapeos de la regla (Color/Tooltip, Label/Text, Link y Event/Animation) indican las formas y son comunes; con más de una métrica cada mapeo tiene un selector "Metric": "All metrics" (por defecto) o una métrica concreta, y su "When" usa los niveles de esa métrica. Cada métrica se evalúa sobre las formas de la regla como si fuese una regla aparte, en orden, y en cada forma gana el nivel más alto (el estado peor), igual que con varias reglas sobre la misma forma; el tooltip muestra una línea (y gráfica) por cada métrica que lo tenga activado. Cada métrica se puede desactivar (ojo), duplicar, mover y quitar; al quitar una métrica sus mapeos pasan a "All metrics". La cabecera de la regla muestra el resultado de la métrica con el nivel más alto y cada métrica el suyo. Con una sola métrica el editor es el de siempre. En el JSON la métrica 1 sigue en la raíz de la regla (formato de 0.9.0) y las demás en `metrics`; una versión anterior del plugin ignora las métricas adicionales. No existe en 0.9.0.
- **Reglas de una forma** (editor de panel): al hacer clic en una forma del diagrama, el editor "Rules" abre las reglas que se le aplican, cierra las demás, se desplaza hasta el mapeo que coincide con la forma (resaltado con borde azul) y una línea indica la forma y sus reglas ("Shape [srv1]: rules 1 (CPU)"; "no rule applies to it" si ninguna la afecta, y entonces no cierra nada). Un nuevo clic en la misma forma vuelve a abrir su regla. No actúa durante "Edit in panel" (los clics seleccionan y mueven formas) ni con el botón "Select the object in the graph". Si la categoría "Mapping" de las opciones de Grafana está plegada, hay que desplegarla. No existe en 0.9.0.
- **Idioma** (botones ES / EN / FR / PT al principio de la categoría "Flowchart" de las opciones): traduce al español, inglés, francés o portugués (de Portugal) los editores del plugin, las listas de opciones, los avisos y los mensajes del panel. La elección se guarda en el navegador (no en el dashboard, así que cada usuario ve su idioma); si no se ha elegido, se usa el idioma del usuario de Grafana cuando es uno de esos cuatro y, si no, el inglés. Los títulos de las categorías de Grafana ("Flowchart", "Mapping", "Inspect") pueden no cambiar hasta volver a abrir el editor o recargar la página. Los mensajes de error ya mostrados se traducen la próxima vez que se generan. No cambia nada de lo que se guarda. No existe en 0.9.0.
- **Secciones de mapeos plegables**: en cada regla, las secciones Color/Tooltip, Label/Text, Link y Event/Animation aparecen plegadas, con el número de mapeos entre paréntesis; un clic en el título las abre o cierra. El botón "Add" está en la cabecera y abre la sección al añadir. El icono (i) muestra al pasar el ratón una breve explicación de la sección. Al hacer clic en una forma del diagrama se abren las secciones con mapeos que la afectan. Cada mapeo se puede duplicar con el botón de copiar de su fila: la copia aparece justo debajo, con la misma forma, métrica, estado y acción. Al pasar el ratón por una regla se marcan todos sus objetos; al pasarlo por un mapeo, solo los objetos de ese mapeo (respetando el interruptor "Regular expression"). Los campos cuyo texto no cabe (id de la forma, URL, valor, listas desplegables) muestran el texto completo al dejar el ratón encima.
- **Nombre de las series**: además de la lista con el host de cada serie (etiquetas del origen de datos), el panel admite la opción estándar "Display name" (y overrides). Con Zabbix, `${__field.labels.host}: ${__field.labels.item}` da nombres distintos por host (`HOST02: CPU Usage for all process`), que son los que se usan en "Apply to metrics".
- **Crear reglas** (1.9.0): plantillas en la flecha de "Add Rule" (Status, Value, Flow), "Create rule for this shape" tras hacer clic en una forma, y "Generate rules from hosts" (una regla de estado por cada host recibido cuyo nombre coincide con el texto o el id de una forma y que aún no tiene regla). Bajo el nombre de cada regla se indica a cuántas formas se aplica y su nivel actual (en amarillo si no coincide ninguna). No existe en 0.9.0.
- **Barra de vista** (1.9.0): botones de zoom +, − y restablecer en la esquina del diagrama al pasar el ratón; no aparece con el mapa de fondo ni durante "Edit in panel". No existe en 0.9.0.
- **Importar un panel de FlowCharting 0.9.0** (1.9.0): Flowchart → "Import from FlowCharting 0.9.0": pega el JSON del panel antiguo (el objeto completo del dashboard o solo sus opciones) y pulsa Import; tras confirmar, sustituye las reglas y el diagrama de este panel. El JSON solo se lee como datos. El plugin sigue sin cargar automáticamente los paneles del original.
- **Opciones que no se guardaban** en 0.9.0 y ahora sí: "Tooltip" desactivado, regla oculta (ojo tachado).
- **Inspector**: el renombrado de IDs se aplica sobre el XML guardado, no sobre el modelo mostrado (0.9.0 guardaba también los colores aplicados por las reglas).
- **Sanitize HTML** (tipo cadena) se conserva pero no tiene efecto, igual que en 0.9.0: draw.io ya sanea las etiquetas HTML.
- **Fechas** (tipo Date): se formatean con la zona horaria del dashboard (0.9.0 usaba siempre la del navegador). Con la zona por defecto ("Browser") el resultado es el mismo.
- **Tablas**: "Last (not null)" / "First (not null)" devuelven valor (en 0.9.0 siempre eran nulos en tablas).
- **Eventos de ancho y alto** sobre la misma forma se aplican juntos (en 0.9.0 el segundo anulaba al primero).
- **Valores de eventos**: los valores de las variables (`${_value}`, `${_formated}`, variables del dashboard) entran en la expresión como datos, nunca como código (ver Seguridad). Expresiones como `${_value} > 50 ? 0 : 1` o `'${_formated}' == 'OK' ? 1 : 0` funcionan igual que en 0.9.0. Si un valor de texto queda fuera de comillas (`$site-$rack`, `${_rule}/$host`), la expresión no se evalúa y se usa el texto sustituido, como ocurría en 0.9.0 (allí daba error de evaluación). Las variables dentro de expresiones regulares (`/${_formated}/`) o de plantillas `` `...` `` no se evalúan: se usa el texto sustituido. Dentro de comillas el valor se conserva literal (`'${_value}'` con `2.00` da `"2.00"`); fuera de comillas un valor numérico es un número (`-${_value}` con `-5` da `5`; en 0.9.0 daba error y devolvía el texto `--5`).
- **Variables locales** (`${_value}`…): se sustituyen todas las apariciones (0.9.0 solo la primera).
- **Graph hover** con una serie de un único punto devuelve ese valor (0.9.0 devolvía nulo). En tablas, un hover en o antes de la primera marca de tiempo devuelve la primera fila (0.9.0 devolvía nulo).
- **Valores literales en eventos**: fuera de comillas, `null`, `NaN`, `true`/`false`, `+5` y hexadecimales (`0x10`) se evalúan como en 0.9.0. Un resultado `undefined` devuelve el texto sustituido. Los números con ceros a la izquierda (`010`, `007`) se interpretan en decimal (0.9.0 los tomaba como octales o, pegados a otro número como en `1${_value}`, como texto: `1007`).
- **Diagrama inválido** (XML mal formado, raíz distinta de `<mxGraphModel>`, IDs de celda duplicados, ninguna forma decodificable): se muestra un error en el panel en lugar de un panel vacío.
- **Esc** solo restablece el zoom si el usuario lo había cambiado.
- El icono de estado ya no abre una alerta al pulsarlo.
- La opción **"Allow draw.io source"** es global (afecta a todos los paneles FlowCharting React de la página), como en 0.9.0.
- "Trace perf" se sustituye por "Debug logs" (consola).
- Las etiquetas y valores de los tooltips se escapan (HTML). Los textos de las etiquetas de las formas los sanea draw.io, como en 0.9.0.

El código conserva la conversión del formato de opciones de 0.9.x (`rulesData` / `flowchartsData`): si se pega en un panel de este plugin el JSON de opciones de un panel antiguo, se interpreta igual.

## Mapa de fondo con hosts de Zabbix

El plugin de Zabbix para Grafana no devuelve el inventario de los hosts (sus tipos de consulta son Metrics, Text, Services, Item ID, Triggers, Problems y User macros). Las coordenadas del inventario (`location_lat`, `location_lon`) se leen de la base de datos de Zabbix con un origen de datos MySQL o PostgreSQL (con un usuario de solo lectura), añadiendo esta consulta al panel en formato **Table**:

```sql
SELECT h.host AS host, i.location_lat AS lat, i.location_lon AS lon
FROM hosts h
JOIN host_inventory i ON i.hostid = h.hostid
WHERE h.status IN (0, 1) AND i.location_lat <> '' AND i.location_lon <> ''
```

**Sin acceso SQL** (1.9.0), dos alternativas que se combinan con la consulta (la consulta tiene prioridad para el mismo host):

- **Locations (host;lat;lon)** en las opciones del mapa: una línea por host, por ejemplo `HOST02;40.4168;-3.7038`. Se admiten `,` o tabulador como separador si no hay ambigüedad, coma decimal, líneas vacías y comentarios con `#`; las líneas no válidas se indican con su número.
- **Propiedades de la forma**: en draw.io, Editar → Editar datos, añade a la forma las propiedades `lat` y `lon` (nombres configurables en "Latitude property"/"Longitude property"). Una forma con coordenadas válidas se coloca en ellas aunque no coincida con ningún host, y tienen prioridad sobre las del host. Si un diagrama antiguo ya tenía propiedades `lat`/`lon` en sus formas, al activar el mapa se usan.

Usa `h.name` en lugar de `h.host` si las formas llevan el nombre visible del host. En el diagrama, cada forma tiene que llevar el nombre del host (sin distinguir mayúsculas) en su texto, su id, la propiedad `host`, o en el nombre de la regla que se le aplica; las formas dentro de grupos no se colocan. Las formas que no son hosts (leyendas, títulos) se quedan en su posición de la pantalla.

**Google Maps**: necesita una clave de API de Google Cloud con la *Map Tiles API* activada y facturación. La clave se guarda en el JSON del dashboard: restríngela en Google Cloud a la dirección de tu Grafana (HTTP referrer) y a la Map Tiles API. El uso de las teselas está sujeto a las condiciones de Google (el logo de Google se muestra en el mapa).

**OpenStreetMap**: las teselas de `tile.openstreetmap.org` están pensadas para un uso moderado (política de uso de OSM); para muchos usuarios conviene un servidor de teselas propio con "Custom tiles (XYZ)".

Si la CSP está activada: `img-src` con `tile.openstreetmap.org`, `*.googleapis.com` y `developers.google.com` (logo), y `connect-src` con `tile.googleapis.com`.

## Seguridad

Los valores de los mapeos de eventos se evalúan como expresiones JavaScript tras sustituir variables (`${_value} > 50 ? 1 : 0`), igual que en 0.9.0. La expresión la escribe quien edita el dashboard. A diferencia de 0.9.0, los valores que llegan del origen de datos o de variables del dashboard (que pueden venir de la URL) no se insertan en el código: la expresión se analiza con un tokenizador de JavaScript y cada referencia se pasa como parámetro, o como contenido escapado si está dentro de una cadena. Los valores numéricos se insertan como números; un valor de texto solo se admite dentro de una cadena entre comillas (escapado). Un valor no puede inyectar código ni leer variables del navegador.

Las variables del dashboard dentro del XML del diagrama se sustituyen como texto, sin escapar XML (igual que en 0.9.0): un valor con `<`, `&` o `"` puede romper el diagrama (se muestra el error en el panel). draw.io sanea el HTML de las etiquetas, por lo que no se ha encontrado forma de ejecutar scripts, pero un valor manipulado sí puede añadir formas o imágenes que carguen URL externas. Usa variables con valores controlados.

La atribución de las teselas XYZ ("Attribution") se muestra como texto: se quitan las etiquetas HTML (las entidades como `&copy;` se conservan).
