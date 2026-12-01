# FlowCharting React

[English](#english) · [Español](#español)

---

## English

**FlowCharting React** (`flowcharting-react-panel`) is a Grafana panel plugin that colors, animates and annotates a [draw.io](https://www.drawio.com/) diagram with your metrics. It is a fork of **FlowCharting 0.9.0** by **Arnaud GENTY** ([algenty/grafana-flowcharting](https://github.com/algenty/grafana-flowcharting)), which stopped working in Grafana 11+ because it depended on AngularJS. The original design and code are the work of Arnaud GENTY (see [NOTICE](NOTICE)); this version migrates them to React and extends them considerably.

**Main additions to 0.9.0:** several metrics per rule, map background with the shapes at the coordinates of their hosts, editing the diagram in the panel, background image, new tooltips with thresholds and statistics, color actions in events, two-way flow on arrows, rule templates and rules generated from hosts, host selection per rule, live metric filter, diagnostics per rule, view toolbar, default colors for dark themes and interface in English, Spanish, French and Portuguese. It also changes how event expressions are evaluated (values are data, never code) and fixes several behaviors of the original. Full list: [differences from FlowCharting 0.9.0](docs/manual.en.md#differences-from-flowcharting-090).

![Diagram with colored shapes and tooltip](src/img/screenshot-diagram.png)
![Rules editor](src/img/screenshot-rules.png)

> **Independent project.** It is not affiliated with, endorsed or sponsored by Grafana Labs, JGraph (draw.io) or the original author. It has its own plugin ID, so it does **not** replace or load panels of the original `agenty-flowcharting-panel`: diagrams and rules are created again (a manual import of a 0.9.0 panel JSON is available).

### Status — please read

- **Unsigned plugin.** Grafana only loads it if you allow it (see below).
- **Partly tested on a real Grafana.** Version 1.9.0 was checked on Grafana 13.3.2 with Zabbix data, in view mode and in part of the panel editor. The changes of 1.9.1 and the rest of the features (map, in-panel editing, import from 0.9.0...) have only been tested with unit tests (Jest) and end-to-end tests (Playwright against a small test app). Expect rough edges and please report them.
- **Requires Grafana 13 or later** (`grafanaDependency >=13.0.0`).

### What it does

- Draw the diagram with the built-in draw.io editor (or paste the XML) and edit it in the panel.
- **Rules** apply to shapes, text, links or events depending on the metric: color by thresholds, show the value, change shapes, blink, rotate, hide, resize, animated flow on arrows, and more. One rule can use several metrics.
- Rule templates (Status, Value, Flow), *Create rule for this shape*, and *Generate rules from hosts*.
- Tooltips with the current value, a small graph with threshold lines, and Avg/Max.
- Click a shape to jump to the rules that affect it.
- Optional **map background** (OpenStreetMap, Google Maps tiles or XYZ tiles); place shapes by host coordinates from a query, from a pasted `host;lat;lon` table or from shape properties.
- Panel background image, zoom/pan, and a view toolbar.
- Interface in English, Spanish, French and Portuguese.

All the options, the differences from 0.9.0, the map and the security notes are explained in the **[manual](docs/manual.en.md)**.

### Install

1. Download `flowcharting-react-panel-X.Y.Z.zip` from the **Releases** page of this repository.
2. Unzip it into your Grafana plugins directory (so you get `.../plugins/flowcharting-react-panel/`).
3. Allow unsigned plugins in `grafana.ini`:

   ```ini
   [plugins]
   allow_loading_unsigned_plugins = flowcharting-react-panel
   ```

4. Restart Grafana. Create or edit a dashboard and choose the **FlowCharting React** visualization.

### Security and network notes

- **Content-Security-Policy.** Event expressions are evaluated with a tokenizer and an `acorn` validation, and values are passed as data, never as code. Even so, the evaluation needs `'unsafe-eval'` in your Grafana CSP. If you cannot allow it, do not use expressions in events.
- **External services.** The diagram editor opens `https://embed.diagrams.net`, and the map background loads tiles from the provider you choose (OpenStreetMap by default). Without Internet access, the editor and the map will not work; the viewer and the rules do. Respect the usage policies of those services.
- While you edit, the diagram XML is loaded into that external editor. Do not put confidential information in a diagram if that is not acceptable for your organization; I have not audited all network traffic of the viewer.

### Develop

Node 22 or later (`.nvmrc` suggests 24), npm.

```bash
npm ci --legacy-peer-deps   # without the flag it fails with ERESOLVE (React 19 vs a dev-only peer)
npm run typecheck
npm run test:ci
npm run build               # creates dist/
bash scripts/e2e-harness.sh # e2e on the test harness (Chromium + Playwright)
npm run package             # flowcharting-react-panel-X.Y.Z.zip (needs bash and zip)
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). `.npmrc` keeps `ignore-scripts=true`; please do not disable it. `docker compose up --build` starts a Grafana with a sample dashboard from `provisioning/` (not yet tested).

### License

Apache-2.0 ([LICENSE](LICENSE)). Original work © Arnaud GENTY and contributors. React migration and additions by Juan A. Nuñez, with the help of Claude (Anthropic). Third-party components are listed in [NOTICE](NOTICE) and their license texts are in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).

---

## Español

**FlowCharting React** (`flowcharting-react-panel`) es un plugin de panel de Grafana que colorea, anima y anota un diagrama de [draw.io](https://www.drawio.com/) con tus métricas. Es un fork de **FlowCharting 0.9.0**, de **Arnaud GENTY** ([algenty/grafana-flowcharting](https://github.com/algenty/grafana-flowcharting)), que dejó de funcionar en Grafana 11+ por depender de AngularJS. El diseño y el código originales son obra de Arnaud GENTY (ver [NOTICE](NOTICE)); esta versión los migra a React y los amplía de forma considerable.

**Principales novedades respecto a 0.9.0:** varias métricas por regla, mapa de fondo con las formas en las coordenadas de sus hosts, edición del diagrama en el panel, imagen de fondo, ventanas emergentes nuevas con umbrales y estadísticas, acciones de color en los eventos, flujo en ambos sentidos en las flechas, plantillas de reglas y reglas generadas por host, host por regla, filtro de métricas en vivo, diagnóstico por regla, barra de vista, colores por defecto para temas oscuros e interfaz en inglés, español, francés y portugués. También cambia cómo se evalúan las expresiones de los eventos (los valores son datos, nunca código) y corrige varios comportamientos del original. Lista completa: [diferencias con FlowCharting 0.9.0](docs/manual.es.md#diferencias-con-flowcharting-090).

> **Proyecto independiente.** No está afiliado, respaldado ni patrocinado por Grafana Labs, JGraph (draw.io) ni el autor original. Tiene su propio ID de plugin, así que **no** sustituye ni carga los paneles del original `agenty-flowcharting-panel`: los diagramas y las reglas se crean de nuevo (hay una importación manual del JSON de un panel 0.9.0).

### Estado — léelo antes de usarlo

- **Plugin sin firmar.** Grafana solo lo carga si lo permites (ver más abajo).
- **Probado en parte en un Grafana real.** La versión 1.9.0 se comprobó en Grafana 13.3.2 con datos de Zabbix, en modo vista y en parte del editor del panel. Los cambios de la 1.9.1 y el resto de funciones (mapa, edición en el panel, importación desde 0.9.0...) solo se han probado con pruebas unitarias (Jest) y e2e (Playwright sobre una app de pruebas). Puede haber fallos: por favor, avísalos.
- **Requiere Grafana 13 o superior.**

### Qué hace

- Dibuja el diagrama con el editor de draw.io integrado (o pega el XML) y edítalo en el propio panel.
- Las **reglas** actúan sobre formas, textos, enlaces o eventos: color por umbrales, mostrar el valor, cambiar la forma, parpadeo, rotación, ocultar, redimensionar, flujo animado en flechas y más. Una regla puede usar varias métricas.
- Plantillas de reglas (Status, Value, Flow), *Create rule for this shape* y *Generate rules from hosts*.
- Ventanas emergentes con el valor actual, una gráfica con líneas de umbral y Avg/Max.
- Al hacer clic en una forma se abren las reglas que la afectan.
- **Mapa de fondo** opcional (OpenStreetMap, teselas de Google Maps o XYZ); las formas se colocan por las coordenadas de su host, desde una consulta, una tabla pegada `host;lat;lon` o propiedades de la forma.
- Imagen de fondo del panel, zoom y desplazamiento, y barra de vista.
- Interfaz en inglés, español, francés y portugués.

Todas las opciones, las diferencias con 0.9.0, el mapa y las notas de seguridad están en el **[manual](docs/manual.es.md)**.

### Instalación

1. Descarga `flowcharting-react-panel-X.Y.Z.zip` de la página de **Releases** de este repositorio.
2. Descomprímelo en el directorio de plugins de Grafana (debe quedar `.../plugins/flowcharting-react-panel/`).
3. Permite plugins sin firmar en `grafana.ini`:

   ```ini
   [plugins]
   allow_loading_unsigned_plugins = flowcharting-react-panel
   ```

4. Reinicia Grafana. Crea o edita un dashboard y elige la visualización **FlowCharting React**.

### Seguridad y red

- **Content-Security-Policy.** Las expresiones de los eventos se evalúan con un tokenizador y una validación con `acorn`, y los valores entran como datos, nunca como código. Aun así, la evaluación necesita `'unsafe-eval'` en la CSP de Grafana. Si no puedes permitirlo, no uses expresiones en los eventos.
- **Servicios externos.** El editor de diagramas abre `https://embed.diagrams.net` y el mapa de fondo carga teselas del proveedor elegido (OpenStreetMap por defecto). Sin Internet, el editor y el mapa no funcionan; el visor y las reglas sí. Respeta las políticas de uso de esos servicios.
- Mientras editas, el XML del diagrama se carga en ese editor externo. No pongas información confidencial en un diagrama si tu organización no lo admite; no he auditado todo el tráfico de red del visor.

### Desarrollo

Node 22 o superior (`.nvmrc` sugiere 24) y npm.

```bash
npm ci --legacy-peer-deps   # sin la opción falla con ERESOLVE (React 19 frente a un peer solo de desarrollo)
npm run typecheck
npm run test:ci
npm run build               # crea dist/
bash scripts/e2e-harness.sh # e2e sobre el banco de pruebas (Chromium + Playwright)
npm run package             # flowcharting-react-panel-X.Y.Z.zip (necesita bash y zip)
```

Consulta [CONTRIBUTING.md](CONTRIBUTING.md) y [SECURITY.md](SECURITY.md). `.npmrc` mantiene `ignore-scripts=true`: no lo desactives. `docker compose up --build` arranca un Grafana con un dashboard de ejemplo de `provisioning/` (aún sin probar).

### Licencia

Apache-2.0 ([LICENSE](LICENSE)). Obra original © Arnaud GENTY y colaboradores. Migración a React y ampliaciones de Juan A. Nuñez, con ayuda de Claude (Anthropic). Los componentes de terceros figuran en [NOTICE](NOTICE) y los textos de sus licencias, en [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
