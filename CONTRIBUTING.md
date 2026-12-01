# Contributing / Cómo colaborar

## English

Bug reports, questions and pull requests are welcome, in English or Spanish. This is a personal project maintained in spare time: answers may take a while.

- **Bugs:** open an issue with the Grafana version, the plugin version, the browser, the steps to reproduce it and, if you can, a minimal diagram (XML) and the panel JSON. **Remove host names, IP addresses, URLs, tokens and API keys first.**
- **Security problems:** do not open a public issue; see [SECURITY.md](SECURITY.md).
- **Pull requests:** keep them small and focused. Before opening one, run `npm ci --legacy-peer-deps`, `npm run typecheck`, `npx eslint src`, `npm run test:ci` and `bash scripts/e2e-harness.sh`.
- Do not change the plugin ID, the files in `.config/` (managed by Grafana plugin tools), `src/libs/drawio/` (third-party) or `ignore-scripts=true` in `.npmrc`.
- Every new interface text needs its translations in `src/i18n/messages.ts` (a test checks it).
- Values from data sources or dashboards must never be evaluated as code or inserted as unescaped HTML.

Contributions are accepted under the project license, Apache-2.0.

## Español

Se agradecen avisos de fallos, preguntas y pull requests, en español o en inglés. Es un proyecto personal mantenido en ratos libres: las respuestas pueden tardar.

- **Fallos:** abre un issue con la versión de Grafana, la del plugin, el navegador, los pasos para reproducirlo y, si puedes, un diagrama mínimo (XML) y el JSON del panel. **Quita antes nombres de equipos, direcciones IP, URL, tokens y claves de API.**
- **Problemas de seguridad:** no abras un issue público; consulta [SECURITY.md](SECURITY.md).
- **Pull requests:** pequeños y con un solo objetivo. Antes, ejecuta `npm ci --legacy-peer-deps`, `npm run typecheck`, `npx eslint src`, `npm run test:ci` y `bash scripts/e2e-harness.sh`.
- No cambies el ID del plugin, los archivos de `.config/` (los gestionan las herramientas de Grafana), `src/libs/drawio/` (terceros) ni `ignore-scripts=true` en `.npmrc`.
- Todo texto nuevo de la interfaz necesita sus traducciones en `src/i18n/messages.ts` (lo comprueba una prueba).
- Los valores que llegan de datos o dashboards nunca se evalúan como código ni se insertan como HTML sin escapar.

Las contribuciones se aceptan con la licencia del proyecto, Apache-2.0.
