#!/usr/bin/env bash
# Pruebas e2e del banco de pruebas (harness/): Chromium + Playwright sobre dist/module.js.
# Reconstruye dist/ y el bundle del harness, crea harness/www/index.html y ejecuta los tests.
# No usa Grafana real. Variable opcional PW_CHROMIUM: ruta a un Chromium ya instalado.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
npx webpack -c harness/webpack.config.js
mkdir -p harness/www
cp harness/index.html harness/www/index.html
cd harness
npx playwright test -c playwright.config.ts "$@"
