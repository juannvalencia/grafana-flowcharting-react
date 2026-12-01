import { test, expect, Page } from '@playwright/test';

async function open(page: Page, query: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message} ${(e.stack || '').split('\n').slice(0, 6).join(' | ')}`));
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
const label = (page: Page, id: string) => ctrl(page, `(c) => c.xgraph.getLabelCell(c.xgraph.getMxCells()['${id}'])`);

test('rules: add, rename, pick a shape in the graph, threshold, remove', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  await page.getByTestId('fc-add-rule').click();
  let o = await options(page);
  expect(o.rulesData.rulesData.length).toBe(4);
  const rule = page.getByTestId('fc-rule-3');
  await expect(rule).toContainText('4 : Rule [myRule]');
  // new rules are expanded
  const alias = rule.getByLabel('Rule name');
  await alias.fill('NewRule');
  await alias.press('Enter');
  await expect(rule).toContainText('4 : Rule [NewRule]');
  // metric pattern
  const pattern = rule.getByLabel('Apply to metrics', { exact: true });
  await pattern.fill('cpu_srv1');
  await pattern.press('Enter');
  // add a color mapping and pick the shape in the graph
  await rule.getByTestId('fc-add-shape').click();
  await rule.getByTestId('fc-map-shape-0').getByLabel('Select the object in the graph').click();
  await expect(page.getByTestId('flowcharting-mapping-banner')).toBeVisible();
  const pos = await page.evaluate(() => {
    const c = (window as any).__h.controller();
    const st = c.xgraph.graph.view.getState(c.xgraph.getMxCells()['srv2']);
    const r = c.container.getBoundingClientRect();
    return { x: r.left + st.getCenterX(), y: r.top + st.getCenterY() };
  });
  await page.mouse.click(pos.x, pos.y);
  await expect(page.getByTestId('flowcharting-mapping-banner')).toHaveCount(0);
  o = await options(page);
  const r = o.rulesData.rulesData[3];
  expect(r.alias).toBe('NewRule');
  expect(r.pattern).toBe('cpu_srv1');
  expect(r.shapeData[0].pattern).toBe('srv2');
  // threshold edition
  const t1 = rule.getByLabel('Threshold 1');
  await t1.fill('95');
  await t1.press('Enter');
  o = await options(page);
  expect(o.rulesData.rulesData[3].thresholds).toEqual([95, 80]);
  // rule applied on srv2
  await page.waitForTimeout(300);
  const fill = await ctrl(page, `(c) => c.xgraph.getStyleCell(c.xgraph.getMxCells()['srv2'], 'fillColor')`);
  // thresholds [95, 80]: 90 < 95 -> level 2 without invert (0.9.0 threshold algorithm)
  expect(String(fill)).toMatch(/^#f53636/);
  // remove with confirmation
  await rule.getByLabel('Remove rule').click();
  await rule.getByRole('button', { name: 'Delete', exact: true }).click();
  o = await options(page);
  expect(o.rulesData.rulesData.length).toBe(3);
  expect(errors).toEqual([]);
});

test('rules: move, clone, hide', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  await page.getByTestId('fc-rule-0').getByLabel('Move down').click();
  let o = await options(page);
  expect(o.rulesData.rulesData.map((r: any) => r.alias)).toEqual(['MEM', 'CPU', 'STATUS']);
  expect(o.rulesData.rulesData.map((r: any) => r.order)).toEqual([1, 2, 3]);
  await page.getByTestId('fc-rule-1').getByLabel('Clone this rule').click();
  o = await options(page);
  expect(o.rulesData.rulesData.map((r: any) => r.alias)).toEqual(['MEM', 'Copy of CPU', 'CPU', 'STATUS']);
  await page.getByTestId('fc-rule-2').getByLabel('Hide/disable this rule').click();
  await page.getByTestId('fc-rule-1').getByLabel('Hide/disable this rule').click();
  o = await options(page);
  expect(o.rulesData.rulesData[2].hidden).toBe(true);
  await page.waitForTimeout(300);
  // CPU rules hidden: srv1 restored
  expect(await label(page, 'srv1')).toBe('Server 1');
  expect(errors).toEqual([]);
});

test('flowchart options: display, invalid xml, prettify/encode', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const editor = page.getByTestId('fc-flowchart-editor');
  await editor.getByLabel('Grid').locator('..').click();
  let o = await options(page);
  expect(o.flowchartsData.flowcharts[0].grid).toBe(true);
  await page.waitForTimeout(200);
  expect(await ctrl(page, `(c) => c.container.style.backgroundImage.length > 0`)).toBe(true);
  // invalid xml
  const src = editor.getByLabel('Source content');
  const before = o.flowchartsData.flowcharts[0].xml;
  await src.fill('<mxGraphModel><root>');
  await editor.getByLabel('Scale').focus();
  await expect(editor).toContainText('Invalid Xml definition');
  o = await options(page);
  expect(o.flowchartsData.flowcharts[0].xml).toBe(before);
  // compress then decode
  await src.fill(before);
  await editor.getByRole('button', { name: 'Compress/Encode' }).click();
  o = await options(page);
  expect(o.flowchartsData.flowcharts[0].xml.startsWith('<mxGraphModel')).toBe(false);
  await page.waitForTimeout(300);
  expect(await label(page, 'srv1')).toBe('Server 1\n90%');
  await editor.getByRole('button', { name: 'Extract/Decode' }).click();
  o = await options(page);
  expect(o.flowchartsData.flowcharts[0].xml.startsWith('<mxGraphModel')).toBe(true);
  // zoom when scale is off
  await editor.getByLabel('Scale').locator('..').click();
  const zoom = editor.getByLabel('Zoom');
  await zoom.fill('50%');
  await zoom.blur();
  o = await options(page);
  expect(o.flowchartsData.flowcharts[0].scale).toBe(false);
  expect(o.flowchartsData.flowcharts[0].zoom).toBe('50%');
  await page.waitForTimeout(300);
  expect(await ctrl(page, `(c) => c.xgraph.graph.view.scale`)).toBeCloseTo(0.5, 2);
  expect(errors).toEqual([]);
});

test('edit with draw.io (embed protocol)', async ({ page, context }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const editor = page.getByTestId('fc-flowchart-editor');
  const url = editor.getByLabel('Editor url');
  await url.fill('http://localhost:3999/fixtures/mock-drawio.html');
  await url.blur();
  const popupPromise = context.waitForEvent('page');
  await editor.getByRole('button', { name: 'Edit Draw' }).click();
  const popup = await popupPromise;
  await popup.waitForEvent('close', { timeout: 10000 });
  await page.waitForTimeout(500);
  const o = await options(page);
  expect(o.flowchartsData.flowcharts[0].xml).toContain('Edited by drawio');
  expect(await label(page, 'srv1')).toBe('Edited by drawio\n90%');
  expect(errors).toEqual([]);
});

test('inspect: list shapes and rename an id', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const inspect = page.getByTestId('fc-inspect-editor');
  await inspect.getByLabel('Enable inspector').locator('..').click();
  const table = inspect.getByTestId('fc-inspect-table');
  await expect(table.locator('tbody tr')).toHaveCount(8);
  const ids = await table.locator('tbody tr td:first-child').allInnerTexts();
  const cell = table.locator('tbody tr').nth(ids.indexOf('srv2')).locator('td').first();
  await cell.dblclick();
  const input = cell.locator('input');
  await input.fill('server2');
  await input.press('Enter');
  await inspect.getByRole('button', { name: /Apply changes/ }).click();
  const o = await options(page);
  expect(o.flowchartsData.flowcharts[0].xml).toContain('id="server2"');
  expect(o.flowchartsData.flowcharts[0].xml).toContain('target="server2"');
  // the colours applied by the rules must not be saved in the definition
  expect(o.flowchartsData.flowcharts[0].xml).not.toContain('f53636');
  expect(errors).toEqual([]);
});

test('editor screenshot', async ({ page }) => {
  await open(page, 'fixture=angular-v1');
  await page.getByTestId('fc-rule-0').locator('div').first().click();
  await page.waitForTimeout(300);
  await page.getByTestId('options-pane').evaluate((el) => (el.scrollTop = 900));
  await page.screenshot({ path: test.info().outputPath('editor.png') });
});

test('audit F1: options changed while draw.io is open are kept', async ({ page, context }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const editor = page.getByTestId('fc-flowchart-editor');
  const url = editor.getByLabel('Editor url');
  await url.fill('http://localhost:3999/fixtures/mock-drawio.html?delay=2500');
  await url.blur();
  const popupPromise = context.waitForEvent('page');
  await editor.getByRole('button', { name: /Edit Draw/ }).click();
  const popup = await popupPromise;
  await page.bringToFront();
  await editor.getByLabel('Grid').locator('..').click();
  await page.getByTestId('fc-add-rule').click();
  await popup.waitForEvent('close', { timeout: 15000 });
  await page.waitForTimeout(500);
  const o = await options(page);
  expect(o.flowchartsData.flowcharts[0].xml).toContain('Edited by drawio');
  expect(o.flowchartsData.flowcharts[0].grid).toBe(true);
  expect(o.rulesData.rulesData.length).toBe(4);
  expect(errors).toEqual([]);
});

test('audit F5: ESC cancels the selection in the graph and removes the banner', async ({ page }) => {
  await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  await rule.getByTestId('fc-map-shape-toggle').click();
  await rule.getByTestId('fc-map-shape-0').getByLabel('Select the object in the graph').click();
  await expect(page.getByTestId('flowcharting-mapping-banner')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('flowcharting-mapping-banner')).toHaveCount(0);
});

test('audit F2: the inspector does not execute HTML of labels', async ({ page }) => {
  await open(page, 'fixture=angular-v1');
  await page.evaluate(() => {
    const o = (window as any).__h.options();
    const f = o.flowchartsData.flowcharts[0];
    const xml = f.xml.replace('value="Alarm text"', 'value="&lt;img src=x onerror=&quot;window.__pwned=(window.__pwned||0)+1&quot;&gt;"');
    (window as any).__h.setOptions({ ...o, flowchartsData: { flowcharts: [{ ...f, xml }] } });
  });
  await page.waitForTimeout(500);
  const inspect = page.getByTestId('fc-inspect-editor');
  await inspect.getByLabel('Enable inspector').locator('..').click();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined();
});

test('audit A1: anonymize does not execute HTML of labels', async ({ page }) => {
  await open(page, 'fixture=angular-v1');
  await page.evaluate(() => {
    const o = (window as any).__h.options();
    const f = o.flowchartsData.flowcharts[0];
    const xml = f.xml.replace('value="Alarm text"', 'value="&lt;img src=x onerror=&quot;window.__pwnedA=1&quot;&gt;"');
    (window as any).__h.setOptions({ ...o, flowchartsData: { flowcharts: [{ ...f, xml }] } });
  });
  await page.waitForTimeout(500);
  await page.getByTestId('fc-inspect-editor').getByRole('button', { name: 'Anonymize' }).click();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as any).__pwnedA)).toBeUndefined();
});

test('audit A2: moving a rule during a pick cancels it', async ({ page }) => {
  await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  await rule.getByTestId('fc-map-shape-toggle').click();
  await rule.getByTestId('fc-map-shape-0').getByLabel('Select the object in the graph').click();
  await expect(page.getByTestId('flowcharting-mapping-banner')).toBeVisible();
  await rule.getByLabel('Move down').click();
  await expect(page.getByTestId('flowcharting-mapping-banner')).toHaveCount(0);
  const o = await options(page);
  expect(o.rulesData.rulesData.map((r: any) => [r.alias, r.shapeData.map((s: any) => s.pattern)])).toEqual([
    ['MEM', ['Server 2']],
    ['CPU', ['srv1']],
    ['STATUS', ['db']],
  ]);
});

test('audit A4: tooltip graphs do not leak resize listeners', async ({ page }) => {
  await open(page, 'fixture=angular-v1&options=0');
  await page.evaluate(() => {
    const w = window as any;
    w.__resizeCount = 0;
    const orig = window.addEventListener;
    window.addEventListener = function (this: any, t: string, f: any, o: any) {
      if (t === 'resize') {
        w.__resizeCount++;
      }
      return orig.call(this, t, f, o);
    } as any;
    const origRm = window.removeEventListener;
    window.removeEventListener = function (this: any, t: string, f: any, o: any) {
      if (t === 'resize') {
        w.__resizeCount--;
      }
      return origRm.call(this, t, f, o);
    } as any;
  });
  const pos = await page.evaluate(() => {
    const c = (window as any).__h.controller();
    const st = c.xgraph.graph.view.getState(c.xgraph.getMxCells()['srv1']);
    const r = c.container.getBoundingClientRect();
    return { x: r.left + st.getCenterX(), y: r.top + st.getCenterY() };
  });
  for (let i = 0; i < 5; i++) {
    await page.mouse.move(pos.x, pos.y);
    await page.mouse.move(pos.x + 1, pos.y + 1);
    await expect(page.locator('div.fc-graph-tooltip svg')).toHaveCount(1, { timeout: 5000 });
    await page.mouse.move(5, 900);
    await page.waitForTimeout(300);
  }
  expect(await page.evaluate(() => (window as any).__resizeCount)).toBeLessThanOrEqual(1);
});

test('audit A5: duplicate ids are reported', async ({ page }) => {
  await open(page, 'fixture=angular-v1');
  const inspect = page.getByTestId('fc-inspect-editor');
  await inspect.getByLabel('Enable inspector').locator('..').click();
  const table = inspect.getByTestId('fc-inspect-table');
  const ids = await table.locator('tbody tr td:first-child').allInnerTexts();
  for (const id of ['srv1', 'srv2']) {
    const cell = table.locator('tbody tr').nth(ids.indexOf(id)).locator('td').first();
    await cell.dblclick();
    await cell.locator('input').fill('dup');
    await cell.locator('input').press('Enter');
  }
  await inspect.getByRole('button', { name: /Apply changes/ }).click();
  await expect(inspect).toContainText('used twice');
  await page.evaluate(() => {
    const o = (window as any).__h.options();
    const f = o.flowchartsData.flowcharts[0];
    (window as any).__h.setOptions({ ...o, flowchartsData: { flowcharts: [{ ...f, xml: f.xml.replace('id="srv2"', 'id="srv1"') }] } });
  });
  await expect(page.getByTestId('flowcharting-panel')).toContainText('duplicate cell id');
});

test('audit round 3 m1: collapsing a rule cancels its pending pick', async ({ page }) => {
  await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  await rule.getByTestId('fc-map-shape-toggle').click();
  await rule.getByTestId('fc-map-shape-0').getByLabel('Select the object in the graph').click();
  await expect(page.getByTestId('flowcharting-mapping-banner')).toBeVisible();
  await rule.locator('div').first().click();
  await expect(page.getByTestId('flowcharting-mapping-banner')).toHaveCount(0);
});

test('user report: switches toggle inside the Grafana options pane Field (unique ids)', async ({ page }) => {
  const errors = await open(page, 'fixture=new');
  const rule = page.getByTestId('fc-rule-0');
  if (!(await rule.getByLabel('Rule name').isVisible())) {
    await rule.getByLabel('Expand rule').click();
  }
  const before = (await options(page)).rulesData.rulesData[0];
  await page.evaluate(() => ((document.querySelector('[data-testid="fc-rule-0"]') as any).__mark = 1));
  // click the visible part of the switch, as a user does
  await rule.locator('input[aria-label="Gradient"] + label').click();
  // the editor is not remounted (the rule stays expanded)
  expect(await page.evaluate(() => (document.querySelector('[data-testid="fc-rule-0"]') as any).__mark)).toBe(1);
  await rule.locator('input[aria-label="Icon state"] + label').click();
  const after = (await options(page)).rulesData.rulesData[0];
  expect(after.gradient).toBe(!before.gradient);
  expect(after.overlayIcon).toBe(!before.overlayIcon);
  // Rule name must not have taken the focus
  expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).not.toBe('Rule name');
  // no duplicated ids in the options pane
  const dup = await page.evaluate(() => {
    const ids = Array.from(document.querySelectorAll('[data-testid="options-pane"] [id]')).map((e) => e.id);
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  expect(dup).toEqual([]);
  expect(errors).toEqual([]);
});

test('user report: "Apply to metrics" lists the received series even when the field holds a regex', async ({ page }) => {
  const errors = await open(page, 'fixture=new');
  const rule = page.getByTestId('fc-rule-0');
  if (!(await rule.getByLabel('Rule name').isVisible())) {
    await rule.getByLabel('Expand rule').click();
  }
  const names: string[] = await ctrl(page, '(c) => c.getMetricNames()');
  expect(names.length).toBeGreaterThan(0);
  await expect(rule.getByTestId('fc-received-metrics')).toContainText(`${names.length} series`);
  await rule.getByLabel('List: Apply to metrics').click();
  const item = rule.getByRole('option', { name: names[names.length - 1], exact: true }).first();
  await expect(item).toBeVisible();
  await item.click();
  const o = await options(page);
  expect(o.rulesData.rulesData[0].pattern).toBe(names[names.length - 1]);
  await expect(rule.getByLabel('Apply to metrics', { exact: true })).toHaveValue(names[names.length - 1]);
  expect(errors).toEqual([]);
});

test('user report: the metric list shows the host of each series', async ({ page }) => {
  const errors = await open(page, 'fixture=zabbix');
  await page.getByTestId('fc-add-rule').click();
  const rule = page.getByTestId('fc-rule-0');
  await rule.getByLabel('List: Apply to metrics').click();
  const items = rule.getByRole('option');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('host: HOST02');
  await expect(items.nth(1)).toContainText('host: HOST01');
  await items.nth(1).click();
  expect((await options(page)).rulesData.rulesData[0].pattern).toBe('CPU Usage for all process');
  expect(errors).toEqual([]);
});

test('default colors option reloads the diagram', async ({ page }) => {
  const errors = await open(page, 'fixture=zabbix');
  const combo = page.getByTestId('fc-flowchart-editor').getByLabel('Default colors');
  await combo.click();
  await page.getByRole('option', { name: /^Light/ }).click();
  await expect.poll(async () => (await options(page)).flowchartsData.flowcharts[0].colors).toBe('light');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = Array.from(document.querySelectorAll('foreignObject div')).find((e) => e.children.length === 0 && e.textContent === '18.4') as HTMLElement;
        return el ? getComputedStyle(el).backgroundColor : null;
      })
    )
    .toBe('rgb(255, 255, 255)');
  expect(errors).toEqual([]);
});

test('background image: upload, fit, opacity, URL, clear', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  // 1x1 red PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
  await page.getByTestId('bg-image-file').setInputFiles({ name: 'bg.png', mimeType: 'image/png', buffer: png });
  await expect.poll(async () => (await options(page)).flowchartsData.flowcharts[0].bgImage).toMatch(/^data:image\/png;base64,/);
  const bg = page.getByTestId('flowcharting-bg-image');
  await expect(bg).toHaveCSS('background-size', 'cover');
  await expect(page.getByLabel('Bg Image URL')).toHaveAttribute('placeholder', 'Embedded image');
  // opacity
  const op = page.getByLabel('Image opacity');
  await op.fill('40');
  await op.press('Tab');
  await expect(bg).toHaveCSS('opacity', '0.4');
  // the graph stays above the image and opaque
  const order = await page.evaluate(() => {
    const w = document.querySelector('[data-testid="flowcharting-panel"]')!;
    return Array.from(w.children).map((e) => e.getAttribute('data-testid'));
  });
  expect(order.indexOf('flowcharting-bg-image')).toBeLessThan(order.indexOf('flowcharting-chart'));
  // URL replaces the uploaded image
  const url = page.getByLabel('Bg Image URL');
  await url.fill('http://localhost:3999/fixtures/none.png');
  await url.press('Tab');
  await expect(bg).toHaveCSS('background-image', 'url("http://localhost:3999/fixtures/none.png")');
  await page.getByLabel('Clear background image').click();
  await expect(bg).toHaveCount(0);
  expect((await options(page)).flowchartsData.flowcharts[0].bgImage).toBeNull();
  expect(errors).toEqual([]);
});

test('edit the diagram in the panel: move, resize, text, undo, save, discard', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const cellInfo = (id: string) =>
    ctrl(page, `(c) => { const g = c.xgraph.graph; const cell = c.xgraph.getMxCells()['${id}']; const s = g.view.getState(cell);
      return { x: cell.geometry.x, y: cell.geometry.y, w: cell.geometry.width, h: cell.geometry.height, style: cell.style,
        label: c.xgraph.getLabelCell(cell), sx: s.x, sy: s.y, sw: s.width, sh: s.height, enabled: g.isEnabled() }; }`) as Promise<any>;
  const storedXml = async () => (await options(page)).flowchartsData.flowcharts[0].xml as string;
  const before = await storedXml();
  const ruled = await cellInfo('srv1');

  await page.getByTestId('fc-edit-in-panel').click();
  await expect(page.getByTestId('flowcharting-edit-banner')).toBeVisible();
  await expect(page.getByText('The diagram is not loaded')).toHaveCount(0);
  await expect(page.getByTestId('fc-edit-in-panel')).toBeDisabled();
  // rules paused: original style and text
  const orig = await cellInfo('srv1');
  expect(orig.enabled).toBe(true);
  expect(orig.style).toContain('fillColor=#dae8fc');
  expect(orig.label).toBe('Server 1');
  expect(ruled.style).not.toBe(orig.style);

  const box = (await page.getByTestId('flowcharting-chart').boundingBox())!;
  // move
  await page.mouse.move(box.x + orig.sx + orig.sw / 2, box.y + orig.sy + orig.sh / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + orig.sx + orig.sw / 2 + 60, box.y + orig.sy + orig.sh / 2 + 40, { steps: 8 });
  await page.mouse.up();
  const moved = await cellInfo('srv1');
  expect(moved.x).toBeGreaterThan(orig.x);
  // resize (bottom-right handle of the selected shape)
  await page.mouse.move(box.x + moved.sx + moved.sw, box.y + moved.sy + moved.sh);
  await page.mouse.down();
  await page.mouse.move(box.x + moved.sx + moved.sw + 40, box.y + moved.sy + moved.sh + 20, { steps: 8 });
  await page.mouse.up();
  const resized = await cellInfo('srv1');
  expect(resized.w).toBeGreaterThan(orig.w);

  // text of srv2: double click, type, click outside
  const s2 = await cellInfo('srv2');
  await page.mouse.dblclick(box.x + s2.sx + s2.sw / 2, box.y + s2.sy + s2.sh / 2);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Edited');
  await page.mouse.click(box.x + 5, box.y + box.height - 5);
  expect((await cellInfo('srv2')).label).toBe('Edited');
  // undo / redo of the text
  await page.keyboard.press('Control+z');
  expect((await cellInfo('srv2')).label).toBe('Server 2');
  await page.getByLabel('Redo').click();
  expect((await cellInfo('srv2')).label).toBe('Edited');
  expect(await storedXml()).toBe(before);

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('flowcharting-edit-banner')).toHaveCount(0);
  const saved = await storedXml();
  expect(saved).toMatch(new RegExp(`id="srv1"[^>]*>\\s*<mxGeometry x="${resized.x}" y="${resized.y}" width="${resized.w}"`));
  expect(saved).toMatch(/id="srv2"/);
  expect(saved).toContain('value="Edited"');
  expect(saved).not.toContain('value="Server 2"');
  // the colors of the rules are not saved
  expect(saved).toContain('fillColor=#dae8fc');
  await page.waitForTimeout(500);
  const after = await cellInfo('srv1');
  expect(after.enabled).toBe(false);
  expect(after.x).toBe(resized.x);
  expect(after.style).toBe(ruled.style);

  // discard
  await page.getByTestId('fc-edit-in-panel').click();
  const d0 = await cellInfo('srv1');
  await page.mouse.move(box.x + d0.sx + d0.sw / 2, box.y + d0.sy + d0.sh / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + d0.sx + d0.sw / 2 - 50, box.y + d0.sy + d0.sh / 2, { steps: 8 });
  await page.mouse.up();
  expect((await cellInfo('srv1')).x).not.toBe(d0.x);
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(page.getByTestId('flowcharting-edit-banner')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect((await cellInfo('srv1')).x).toBe(d0.x);
  expect(await storedXml()).toBe(saved);
  expect(errors).toEqual([]);
});

test('a rule named like a host lists only the series of that host', async ({ page }) => {
  const errors = await open(page, 'fixture=zabbix');
  await page.getByTestId('fc-add-rule').click();
  const rule = page.getByTestId('fc-rule-0');
  // not a host name: all the series, no filter line
  await expect(rule.getByTestId('fc-metrics-host-filter')).toHaveCount(0);
  const name = rule.getByLabel('Rule name');
  await name.fill('host01');
  await name.press('Enter');
  await expect(rule.getByTestId('fc-metrics-host-filter')).toContainText('1 series of host host01');
  await rule.getByLabel('List: Apply to metrics').click();
  let items = rule.getByRole('option');
  await expect(items).toHaveCount(1);
  await expect(items.nth(0)).toContainText('host: HOST01');
  await page.keyboard.press('Escape');
  await rule.getByRole('button', { name: 'Show all hosts' }).click();
  await rule.getByLabel('List: Apply to metrics').click();
  items = rule.getByRole('option');
  await expect(items).toHaveCount(2);
  await page.keyboard.press('Escape');
  // the rule uses the series of both hosts (same name) until a host is chosen
  const pattern = rule.getByLabel('Apply to metrics', { exact: true });
  await pattern.fill('CPU Usage for all process');
  await pattern.press('Enter');
  await expect(rule.getByTestId('fc-rule-series')).toContainText('Uses 2 series (HOST02, HOST01)');
  const host = rule.getByLabel('Rule host', { exact: true });
  await host.fill('HOST01');
  await host.press('Enter');
  expect((await options(page)).rulesData.rulesData[0].host).toBe('HOST01');
  await expect(rule.getByTestId('fc-rule-series')).toHaveText('Uses 1 series (HOST01)');
  expect(errors).toEqual([]);
});

test('user report: "Apply to metrics" list scrolls and filters while typing (text and regex)', async ({ page }) => {
  const errors = await open(page, 'fixture=zabbix-many');
  await page.getByTestId('fc-add-rule').click();
  const rule = page.getByTestId('fc-rule-0');
  const pattern = rule.getByLabel('Apply to metrics', { exact: true });
  const list = rule.getByRole('listbox', { name: 'Matches: Apply to metrics' });
  const summary = rule.getByTestId('fc-metric-filter-summary');

  // list button: every series, scrollable with the mouse wheel
  await rule.getByLabel('List: Apply to metrics').click();
  await expect(rule.getByRole('option')).toHaveCount(80);
  const box = await list.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
  expect(box.sh).toBeGreaterThan(box.ch);
  await list.hover();
  await page.mouse.wheel(0, 400);
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

  // keyboard: continues from the option under the mouse; the list scrolls without the
  // parked pointer taking the highlight back
  const active = rule.locator('[role="option"][aria-selected="true"]');
  const start = (await active.count()) > 0 ? Number(await active.getAttribute('data-index')) : -1;
  for (let i = 0; i < 30; i++) {
    await pattern.press('ArrowDown');
  }
  await expect(active).toHaveAttribute('data-index', String(start + 30));
  await expect(active).toBeInViewport();
  await pattern.press('PageUp');
  await expect(active).toHaveAttribute('data-index', String(start + 20));
  await pattern.press('Escape');
  await expect(list).toHaveCount(0);

  // plain text: contains, also in the labels (host)
  await pattern.fill('srv07');
  await expect(rule.getByRole('option')).toHaveCount(5);
  await pattern.fill('cpu');
  await expect(rule.getByRole('option')).toHaveCount(32);
  await expect(summary).toContainText('Exact name: the rule applies to 0');

  // regex being written, then closed
  await pattern.fill('/^SRV01: ');
  await expect(summary).toContainText('Regex not closed');
  await expect(rule.getByRole('option')).toHaveCount(5);
  await pattern.fill('/^SRV0[12]: (CPU|Memory)/');
  await expect(summary).toHaveText('Regex: the rule applies to 4 of 80 series.');
  await expect(rule.getByRole('option')).toHaveCount(4);
  await pattern.fill('/^SRV0[12/');
  await expect(rule.getByTestId('fc-metric-filter-error')).toBeVisible();

  // Enter picks the active option and saves it
  await pattern.fill('srv16: memory');
  await pattern.press('ArrowDown');
  await pattern.press('Enter');
  await expect(pattern).toHaveValue('SRV16: Memory used');
  expect((await options(page)).rulesData.rulesData[0].pattern).toBe('SRV16: Memory used');
  await expect(rule.getByTestId('fc-rule-series')).toContainText('Uses 1 series (SRV16)');

  // a regex typed and committed with Enter (no active option) is saved as typed
  await pattern.fill('/SRV1[0-6]: Ping/');
  await pattern.press('Enter');
  expect((await options(page)).rulesData.rulesData[0].pattern).toBe('/SRV1[0-6]: Ping/');
  await expect(rule.getByTestId('fc-rule-series')).toContainText('Uses 7 series');
  expect(errors).toEqual([]);
});

test('rules: several metrics with their own settings and mappings per metric', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  // single metric: settings shown directly, no metric cards
  await expect(rule.getByTestId('fc-metrics')).toHaveCount(0);
  await expect(rule.getByLabel('Metric', { exact: true })).toHaveCount(0);
  await rule.getByTestId('fc-add-metric').click();
  let o = await options(page);
  expect(o.rulesData.rulesData[0].metrics.length).toBe(1);
  expect(o.rulesData.rulesData[0].pattern).toBe('cpu_srv1');
  await expect(rule.getByTestId('fc-metrics')).toBeVisible();
  await expect(rule).toContainText('2 metrics');
  // the new metric is open; its own pattern, decimals and thresholds
  const m2 = rule.getByTestId('fc-metric-2');
  const pattern = m2.getByLabel('Apply to metrics', { exact: true });
  await pattern.fill('mem_srv2');
  await pattern.press('Enter');
  const decimals = m2.getByLabel('Decimals');
  await decimals.fill('0');
  await decimals.press('Enter');
  const t1 = m2.getByLabel('Threshold 1');
  await t1.fill('5');
  await t1.press('Enter');
  o = await options(page);
  const r = o.rulesData.rulesData[0];
  expect(r.metrics[0].pattern).toBe('mem_srv2');
  expect(r.metrics[0].decimals).toBe(0);
  expect(r.metrics[0].thresholds[0]).toBe(5);
  // main metric unchanged
  expect(r.pattern).toBe('cpu_srv1');
  expect(r.decimals).toBe(0);
  expect(r.thresholds).toEqual([50, 80]);
  await expect(m2).toContainText('Metric 2: mem_srv2');
  // text mapping of srv1 driven by metric 2 only
  await rule.getByTestId('fc-map-text-toggle').click();
  const textMap = rule.getByTestId('fc-map-text-0');
  await textMap.getByLabel('Metric', { exact: true }).click();
  await page.getByRole('option', { name: '2: mem_srv2' }).click();
  o = await options(page);
  expect(o.rulesData.rulesData[0].textData[0].metric).toBe(2);
  await page.waitForTimeout(300);
  // mem_srv2 current = 20 (short, 0 decimals); cpu (90%) no longer writes this label
  expect(String(await label(page, 'srv1'))).toMatch(/20/);
  expect(String(await label(page, 'srv1'))).not.toMatch(/90%/);
  // remove metric 2: the mapping applies again to all metrics
  await m2.getByLabel('Remove metric').click();
  o = await options(page);
  expect(o.rulesData.rulesData[0].metrics).toEqual([]);
  expect(o.rulesData.rulesData[0].textData[0].metric).toBe(0);
  await expect(rule.getByTestId('fc-metrics')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('rules: clicking a shape opens the rules that apply to it', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const clickShape = async (id: string) => {
    const pos = await page.evaluate((cellId) => {
      const c = (window as any).__h.controller();
      const st = c.xgraph.graph.view.getState(c.xgraph.getMxCells()[cellId]);
      const r = c.container.getBoundingClientRect();
      return { x: r.left + st.getCenterX(), y: r.top + st.getCenterY() };
    }, id);
    await page.mouse.click(pos.x, pos.y);
    await page.waitForTimeout(200);
  };
  const notice = page.getByTestId('fc-focus-notice');
  await expect(notice).toHaveCount(0);
  // the user has the rule MEM open
  await page.getByTestId('fc-rule-1').locator('div').first().click();
  await expect(page.getByTestId('fc-rule-1').getByLabel('Rule name')).toBeVisible();
  // click srv1: rule CPU opens, MEM closes, the matching mappings are highlighted
  await clickShape('srv1');
  await expect(notice).toContainText('Shape [srv1]');
  await expect(notice).toContainText('rules 1 (CPU)');
  await expect(page.getByTestId('fc-rule-0').getByLabel('Rule name')).toBeVisible();
  await expect(page.getByTestId('fc-rule-1').getByLabel('Rule name')).toHaveCount(0);
  await expect(page.getByTestId('fc-rule-0').getByTestId('fc-map-shape-0')).toHaveAttribute('data-fc-focus', 'true');
  await expect(page.getByTestId('fc-rule-0').getByTestId('fc-map-text-0')).toHaveAttribute('data-fc-focus', 'true');
  // db: rule STATUS
  await clickShape('db');
  await expect(notice).toContainText('rules 3 (STATUS)');
  await expect(page.getByTestId('fc-rule-2').getByLabel('Rule name')).toBeVisible();
  await expect(page.getByTestId('fc-rule-0').getByLabel('Rule name')).toHaveCount(0);
  // a shape without rules changes nothing but says so
  await clickShape('host');
  await expect(notice).toContainText('no rule applies');
  await expect(page.getByTestId('fc-rule-2').getByLabel('Rule name')).toBeVisible();
  // the same shape clicked again reopens its rule that the user closed
  await page.getByTestId('fc-rule-2').locator('div').first().click();
  await expect(page.getByTestId('fc-rule-2').getByLabel('Rule name')).toHaveCount(0);
  await clickShape('db');
  await expect(page.getByTestId('fc-rule-2').getByLabel('Rule name')).toBeVisible();
  // the pick of "Select the object in the graph" does not move the focus
  await page.getByTestId('fc-rule-2').getByTestId('fc-add-shape').click();
  await page.getByTestId('fc-rule-2').getByTestId('fc-map-shape-1').getByLabel('Select the object in the graph').click();
  await clickShape('srv2');
  await expect(notice).toContainText('Shape [db]');
  expect(errors).toEqual([]);
});

test('mapping sections collapse, show an info tooltip; the language can be changed', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  // collapsed by default with the number of mappings
  const toggle = rule.getByTestId('fc-map-shape-toggle');
  await expect(toggle).toContainText('Color/Tooltip Mappings');
  await expect(toggle).toContainText('(1)');
  await expect(rule.getByTestId('fc-map-shape-0')).toHaveCount(0);
  await expect(rule.getByTestId('fc-map-event-toggle')).toContainText('(2)');
  await toggle.click();
  await expect(rule.getByTestId('fc-map-shape-0')).toBeVisible();
  await toggle.click();
  await expect(rule.getByTestId('fc-map-shape-0')).toHaveCount(0);
  // "Add" in the header opens the section
  await rule.getByTestId('fc-add-link').click();
  await expect(rule.getByTestId('fc-map-link-0')).toBeVisible();
  // info tooltip
  await rule.getByTestId('fc-map-event-info').hover();
  await expect(page.locator('[role="tooltip"]').filter({ hasText: 'Shapes that change when the metric reaches a level' })).toBeVisible();

  // Spanish
  await page.getByTestId('fc-language').getByRole('radio', { name: 'Español' }).check({ force: true });
  await expect(rule).toContainText('1 : Regla [CPU]');
  await expect(rule.getByTestId('fc-map-shape-toggle')).toContainText('Mapeos de color/tooltip');
  await expect(rule.getByTestId('fc-add-metric')).toContainText('Añadir métrica');
  await expect(rule.getByLabel('Aggregation')).toHaveValue('Último');
  await expect(page.getByTestId('fc-flowchart-editor')).toContainText('Definición');
  await expect(page.getByTestId('fc-inspect-editor')).toContainText('Depuración');
  await rule.getByTestId('fc-map-event-info').hover();
  await expect(page.locator('[role="tooltip"]').filter({ hasText: 'Formas que cambian cuando la métrica alcanza un nivel' })).toBeVisible();
  // the choice is kept in the browser
  await page.reload();
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, { timeout: 30000 });
  await expect(page.getByTestId('fc-flowchart-editor')).toContainText('Definición');
  // French and Portuguese
  await page.getByTestId('fc-language').getByRole('radio', { name: 'Français' }).check({ force: true });
  await expect(page.getByTestId('fc-rules-editor')).toContainText('Ajouter une règle');
  await page.getByTestId('fc-language').getByRole('radio', { name: 'Português' }).check({ force: true });
  await expect(page.getByTestId('fc-rules-editor')).toContainText('Adicionar regra');
  await page.getByTestId('fc-language').getByRole('radio', { name: 'English' }).check({ force: true });
  await expect(page.getByTestId('fc-rules-editor')).toContainText('Add Rule');
  // saved options are not affected by the language
  const o = await options(page);
  expect(o.rulesData.rulesData[0].aggregation).toBe('current');
  expect(errors).toEqual([]);
});

test('mappings can be duplicated', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  await rule.getByTestId('fc-map-event-toggle').click();
  await expect(rule.getByTestId('fc-map-event-toggle')).toContainText('(2)');
  // event 0: animated flow on e1
  await rule.getByTestId('fc-map-event-0').getByLabel('Duplicate this mapping').click();
  await expect(rule.getByTestId('fc-map-event-toggle')).toContainText('(3)');
  const o = await options(page);
  const ev = o.rulesData.rulesData[0].eventData;
  expect(ev.length).toBe(3);
  expect(ev[1]).toEqual(ev[0]);
  expect(ev[0].style).toBe('class_mxEdgeFlow');
  expect(ev[2].pattern).toBe('t1');
  // the copy is independent
  const what = rule.getByTestId('fc-map-event-1').getByLabel('What', { exact: true });
  await what.fill('srv2');
  await what.press('Enter');
  const o2 = await options(page);
  expect(o2.rulesData.rulesData[0].eventData[0].pattern).toBe('e1');
  expect(o2.rulesData.rulesData[0].eventData[1].pattern).toBe('srv2');
  expect(errors).toEqual([]);
});

test('audit 11: a disabled additional metric stays disabled; SPACE on a section header does not pan', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  await rule.getByTestId('fc-add-metric').click();
  const m2 = rule.getByTestId('fc-metric-2');
  await m2.getByLabel('Disable this metric').click();
  await expect(m2.getByLabel('Enable this metric')).toBeVisible();
  let o = await options(page);
  expect(o.rulesData.rulesData[0].metrics[0].disabled).toBe(true);
  // another change of the rule keeps it
  const alias = rule.getByLabel('Rule name');
  await alias.fill('CPU2');
  await alias.press('Enter');
  o = await options(page);
  expect(o.rulesData.rulesData[0].metrics[0].disabled).toBe(true);
  await m2.getByLabel('Enable this metric').click();
  o = await options(page);
  expect(o.rulesData.rulesData[0].metrics[0].disabled).toBe(false);

  // keyboard focus on a collapsible header, pointer over the diagram: SPACE toggles the section only.
  // This headless Chromium never matches :hover (audit 11 o1): the pointer over the diagram is simulated.
  const chart = page.getByTestId('flowcharting-chart');
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="flowcharting-chart"]') as any;
    el.matches = (sel: string) => sel === ':hover' || Element.prototype.matches.call(el, sel);
  });
  // control: focus on the page body, SPACE pans
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.down('Space');
  await expect(chart).toHaveClass(/fc-space-pan/);
  await page.keyboard.up('Space');
  await expect(chart).not.toHaveClass(/fc-space-pan/);
  // focus on the section header: no pan, the section opens
  const toggle = rule.getByTestId('fc-map-shape-toggle');
  await toggle.focus();
  await page.keyboard.down('Space');
  await expect(rule.getByTestId('fc-map-shape-0')).toBeVisible();
  await expect(chart).not.toHaveClass(/fc-space-pan/);
  await page.keyboard.up('Space');
  expect(errors).toEqual([]);
});

test('event action "change fill color" with the color picker', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  await rule.getByTestId('fc-map-event-toggle').click();
  const row = rule.getByTestId('fc-map-event-0');
  // event 0 of CPU (level "All"): target srv1, action fill color
  const what = row.getByLabel('What', { exact: true });
  await what.fill('srv1');
  await what.press('Enter');
  await expect(row.getByTestId('fc-event-color')).toHaveCount(0);
  await row.getByLabel('Action').click();
  await page.getByRole('option', { name: 'Shape : Change fill color' }).click();
  await expect(row.getByTestId('fc-event-color')).toBeVisible();
  let o = await options(page);
  expect(o.rulesData.rulesData[0].eventData[0]).toMatchObject({ pattern: 'srv1', style: 'fillColor', value: '#f2495c' });
  const fill = () => ctrl(page, `(c) => c.xgraph.getStyleCell(c.xgraph.getMxCells()['srv1'], 'fillColor')`);
  await expect.poll(fill).toBe('#f2495c');
  // pick a color in the palette of Grafana
  await row.getByTestId('fc-event-color').getByRole('button').click();
  await page.getByRole('button', { name: 'green color', exact: true }).click();
  await page.keyboard.press('Escape');
  o = await options(page);
  const value = o.rulesData.rulesData[0].eventData[0].value;
  expect(value).toMatch(/^#[0-9a-f]{6}$/i);
  expect(value).not.toBe('#f2495c');
  await expect.poll(async () => String(await fill()).toLowerCase()).toBe(value.toLowerCase());
  expect(errors).toEqual([]);
});

const highlighted = (page: Page) =>
  ctrl(page, `(c) => Object.values(c.xgraph.getMxCells()).filter((m) => m.highlight).map((m) => m.id).sort()`) as Promise<string[]>;

test('hovering a mapping marks only its own shapes; hovering the rule marks all of them', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  await rule.getByTestId('fc-map-event-toggle').click();
  await rule.getByTestId('fc-map-shape-toggle').click();
  // over the header of the rule: every shape of the rule (t1 is hidden by the rule: it has nothing to mark)
  await rule.locator('div').first().hover();
  expect(await highlighted(page)).toEqual(['e1', 'srv1']);
  // over the event on e1: only e1
  await rule.getByTestId('fc-map-event-0').hover();
  expect(await highlighted(page)).toEqual(['e1']);
  // over the color mapping on srv1: only srv1
  await rule.getByTestId('fc-map-shape-0').hover();
  expect(await highlighted(page)).toEqual(['srv1']);
  // back over the rule (not over a mapping): the shapes of the rule
  await rule.locator('div').first().hover();
  expect(await highlighted(page)).toEqual(['e1', 'srv1']);
  // outside of the rules: nothing
  await page.mouse.move(5, 5);
  expect(await highlighted(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('a field cut by its width shows its whole text (title)', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  await rule.getByTestId('fc-map-event-toggle').click();
  const row = rule.getByTestId('fc-map-event-0');
  // text field: a long id
  const longId = 'sLCOhdiSq9O26tQ_C2Dx-59-with-a-very-long-identifier-that-does-not-fit-in-the-field-0123456789';
  const what = row.getByLabel('What', { exact: true });
  await what.fill(longId);
  await what.press('Enter');
  await what.hover();
  await expect(what).toHaveAttribute('title', new RegExp('^' + longId));
  // short text: only the help text (no copy of the value)
  await what.fill('e1');
  await what.press('Enter');
  await page.mouse.move(5, 5);
  await what.hover();
  expect(await what.getAttribute('title')).not.toContain('e1\n');
  // list: option with a long text
  const action = row.getByLabel('Action', { exact: true });
  await action.click();
  await action.fill('both ways');
  await page.getByRole('option', { name: 'Arrow : Animate flow both ways (double line)' }).click();
  await action.hover();
  await expect(action.locator('xpath=ancestor::span[@title][1]')).toHaveAttribute('title', 'Arrow : Animate flow both ways (double line)');
  // rule name in the header
  await expect(rule.locator('span[title^="1 : Rule"]')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('audit 12 m3: changing between color actions keeps the variable of the value', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1');
  const rule = page.getByTestId('fc-rule-0');
  await rule.locator('div').first().click();
  await rule.getByTestId('fc-map-event-toggle').click();
  const row = rule.getByTestId('fc-map-event-0');
  const action = async (name: string) => {
    await row.getByLabel('Action').click();
    await page.getByRole('option', { name }).click();
  };
  await action('Shape : Change fill color');
  const value = row.getByLabel('Value', { exact: true });
  await value.fill('${_color}');
  await value.press('Enter');
  await action('Shape : Change border/line color');
  const o = await options(page);
  expect(o.rulesData.rulesData[0].eventData[0]).toMatchObject({ style: 'strokeColor', value: '${_color}' });
  expect(errors).toEqual([]);
});
