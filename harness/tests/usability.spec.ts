import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

async function open(page: Page, query: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) {
      errors.push(`console: ${m.text()}`);
    }
  });
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, {
    timeout: 30000,
  });
  await page.waitForTimeout(300);
  return errors;
}
const options = (page: Page) => page.evaluate(() => (window as any).__h.options()) as Promise<any>;
const ctrl = (page: Page, fn: string) => page.evaluate(`(() => { const c = __h.controller(0); return (${fn})(c); })()`);
const tb = (page: Page, id: string) => page.getByTestId(id).evaluate((el: HTMLElement) => el.click());
const scale = () => `(c) => c.xgraph.graph.view.scale`;

test('rule templates: status, value and flow add a rule with its shape diagnostics', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const before = (await options(page)).rulesData.rulesData.length;
  for (const [i, kind] of (['status', 'value', 'flow'] as const).entries()) {
    await page.getByRole('button', { name: 'Rule templates' }).click();
    await page.getByTestId(`fc-add-rule-${kind}`).click();
    await expect.poll(async () => (await options(page)).rulesData.rulesData.length).toBe(before + i + 1);
    await expect(page.getByTestId(`fc-rule-${before + i}`)).toBeVisible();
    // the diagnostics badge shows a shape count
    await expect(page.getByTestId(`fc-rule-diag-${before + i}`)).toContainText(/\d+ shapes/);
  }
  const o = await options(page);
  expect(new Set(o.rulesData.rulesData.slice(before).map((r: any) => r.alias)).size).toBe(3);
  expect(errors).toEqual([]);
});

test('click a shape and create a rule for it', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const before = (await options(page)).rulesData.rulesData.length;
  const pos = await page.evaluate(() => {
    const c = (window as any).__h.controller();
    const st = c.xgraph.graph.view.getState(c.xgraph.getMxCells()['host']);
    const r = c.container.getBoundingClientRect();
    return { x: r.left + st.getCenterX(), y: r.top + st.getCenterY() };
  });
  await page.mouse.click(pos.x, pos.y);
  const notice = page.getByTestId('fc-focus-notice');
  await expect(notice).toContainText('Shape [host]');
  await expect(notice).toContainText('no rule applies');
  await page.getByTestId('fc-create-rule-for-shape').click();
  await expect.poll(async () => (await options(page)).rulesData.rulesData.length).toBe(before + 1);
  const o = await options(page);
  const rule = o.rulesData.rulesData[before];
  expect(rule.shapeData[0].pattern).toBe('/^host$/');
  await expect(page.getByTestId(`fc-rule-diag-${before}`)).toContainText('1 shape ');
  // the notice now lists the new rule for the shape
  await expect(notice).toContainText(`rules ${before + 1}`);
  expect(errors).toEqual([]);
});

test('generate rules from hosts: one rule per host with a shape of its name', async ({ page }) => {
  const errors = await open(page, 'fixture=zabbix-hostshapes');
  expect((await options(page)).rulesData.rulesData.length).toBe(0);
  await page.getByTestId('fc-generate-host-rules').click();
  await expect(page.getByTestId('fc-generate-host-result')).toContainText('2 rules created');
  const o = await options(page);
  expect(o.rulesData.rulesData.length).toBe(2);
  expect(o.rulesData.rulesData.map((r: any) => r.host).sort()).toEqual(['HOST01', 'HOST02']);
  await expect(page.getByTestId('fc-rule-diag-0')).toContainText('1 shape ');
  await expect(page.getByTestId('fc-rule-diag-1')).toContainText('1 shape ');
  // second click: nothing left to create
  await page.getByTestId('fc-generate-host-rules').click();
  await expect(page.getByTestId('fc-generate-host-result')).toContainText('No host matches');
  expect((await options(page)).rulesData.rulesData.length).toBe(2);
  expect(errors).toEqual([]);
});

test('generate rules from hosts: no result when no shape carries a host name', async ({ page }) => {
  await open(page, 'fixture=zabbix');
  await page.getByTestId('fc-generate-host-rules').click();
  await expect(page.getByTestId('fc-generate-host-result')).toContainText('No host matches');
  expect((await options(page)).rulesData.rulesData.length).toBe(0);
});

test('view toolbar: zoom in, zoom out and reset change and restore the scale', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const s0 = (await ctrl(page, scale())) as number;
  await expect(page.getByTestId('fc-view-toolbar')).toBeAttached();
  // the toolbar is shown on hover (not evaluated by this Chromium): its buttons are clicked by script
  await tb(page, 'fc-view-zoom-in');
  await expect.poll(() => ctrl(page, scale())).toBeGreaterThan(s0);
  const s1 = (await ctrl(page, scale())) as number;
  await tb(page, 'fc-view-zoom-in');
  await expect.poll(() => ctrl(page, scale())).toBeGreaterThan(s1);
  await tb(page, 'fc-view-zoom-out');
  await tb(page, 'fc-view-zoom-out');
  await tb(page, 'fc-view-zoom-out');
  await expect.poll(() => ctrl(page, scale())).toBeLessThan(s0);
  await tb(page, 'fc-view-reset');
  await expect.poll(() => ctrl(page, scale())).toBeCloseTo(s0, 5);
  expect(errors).toEqual([]);
});

test('import a 0.9.0 panel JSON: confirmation, replaced rules and diagram; invalid JSON shows an error', async ({ page }) => {
  const errors = await open(page, 'fixture=zabbix');
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'angular-v1.json'), 'utf8'));
  expect((await options(page)).rulesData.rulesData.length).toBe(0);
  await page.getByTestId('fc-import-section').locator('summary').click();
  const text = page.getByTestId('fc-import-text');
  const apply = page.getByTestId('fc-import-apply');
  // invalid JSON
  await text.fill('{ this is not json');
  await apply.click();
  await expect(page.getByTestId('fc-import-error')).toBeVisible();
  await expect(page.getByTestId('fc-import-confirm')).toHaveCount(0);
  expect((await options(page)).rulesData.rulesData.length).toBe(0);
  // valid panel: asks for confirmation before replacing
  await text.fill(JSON.stringify(fixture.panel));
  await apply.click();
  await expect(page.getByTestId('fc-import-confirm')).toBeVisible();
  expect((await options(page)).rulesData.rulesData.length).toBe(0);
  await page.getByTestId('fc-import-confirm').click();
  await expect(page.getByTestId('fc-import-done')).toBeVisible();
  await expect(page.getByTestId('fc-import-error')).toHaveCount(0);
  const o = await options(page);
  expect(o.rulesData.rulesData.map((r: any) => r.alias)).toEqual(['CPU', 'MEM', 'STATUS']);
  expect(o.flowchartsData.flowcharts[0].xml).toContain('srv1');
  await expect.poll(() => ctrl(page, `(c) => !!c.xgraph.getMxCells()['srv1']`)).toBe(true);
  expect(errors).toEqual([]);
});

test('map: pasted locations place the host shapes without a coordinates query; invalid lines are reported', async ({ page }) => {
  const errors = await open(page, 'fixture=geomap-paste');
  await expect(page.getByTestId('flowcharting-map')).toBeVisible();
  // no query: no host has coordinates yet
  await expect(page.getByTestId('fc-map-status')).toContainText('No table with latitude and longitude columns');
  const area = page.getByTestId('fc-map-locations');
  await area.fill('# host;lat;lon\nHOST02;40.4168;-3.7038\nHOST01;41,3874;2,1686\nthis line is broken');
  await area.blur();
  await expect(page.getByTestId('fc-map-locations-invalid')).toContainText('4');
  await expect(page.getByTestId('fc-map-status')).toContainText('2 hosts with coordinates, 2 placed on shapes');
  expect((await options(page)).flowchartsData.flowcharts[0].map.locations).toContain('HOST02;40.4168;-3.7038');
  // the shape sits on the projected coordinates of its host
  await expect
    .poll(() =>
      ctrl(
        page,
        `(c) => { const g = c.xgraph.getMxCells()['fw'].geometry; const p = c.mapBinding.project(40.4168, -3.7038);
          return Math.abs(g.x + g.width / 2 - p[0]) < 1 && Math.abs(g.y + g.height / 2 - p[1]) < 1; }`
      )
    )
    .toBe(true);
  expect(errors).toEqual([]);
});
