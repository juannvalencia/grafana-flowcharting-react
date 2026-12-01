import { test, expect, Page } from '@playwright/test';
import * as path from 'path';

// Catalog screenshots of the plugin. Skipped unless SCREENSHOTS=1:
//   SCREENSHOTS=1 PW_CHROMIUM=/usr/bin/google-chrome npx playwright test -c playwright.config.ts screenshots
const OUT = path.join(__dirname, '..', '..', 'src', 'img');
test.skip(process.env.SCREENSHOTS !== '1', 'set SCREENSHOTS=1 to regenerate the catalog screenshots');
test.use({ viewport: { width: 1200, height: 700 } });

async function open(page: Page, query: string) {
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, {
    timeout: 30000,
  });
  await page.waitForTimeout(800);
}

test('@screenshots diagram with colored shapes and a tooltip', async ({ page }) => {
  await open(page, 'fixture=angular-v1&options=0');
  const pos = await page.evaluate(() => {
    const c = (window as any).__h.controller();
    const st = c.xgraph.graph.view.getState(c.xgraph.getMxCells()['srv1']);
    const r = c.container.getBoundingClientRect();
    return { x: r.left + st.getCenterX(), y: r.top + st.getCenterY() };
  });
  await page.mouse.move(pos.x, pos.y);
  await page.mouse.move(pos.x + 1, pos.y + 1);
  await expect(page.locator('div.fc-graph-tooltip svg')).toHaveCount(1, { timeout: 5000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, 'screenshot-diagram.png'), clip: { x: 0, y: 0, width: 820, height: 470 } });
});

test('@screenshots rules editor with a rule expanded', async ({ page }) => {
  await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  await rule.getByTestId('fc-map-shape-toggle').click();
  await page.waitForTimeout(300);
  await rule.scrollIntoViewIfNeeded();
  await page.getByTestId('options-pane').evaluate((el, y) => (el.scrollTop = y), await rule.evaluate((el) => (el as HTMLElement).offsetTop - 40).catch(() => 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, 'screenshot-rules.png') });
});

test('@screenshots map background', async ({ page }) => {
  await open(page, 'fixture=geomap&options=0');
  await expect(page.getByTestId('flowcharting-map')).toBeVisible();
  await page.waitForTimeout(2500);
  // needs internet for the tiles (OSM): without it only the shapes render, so run this one with network access
  await page.screenshot({ path: path.join(OUT, 'screenshot-map.png'), clip: { x: 0, y: 0, width: 820, height: 470 } });
});
