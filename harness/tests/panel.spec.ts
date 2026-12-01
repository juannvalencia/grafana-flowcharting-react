import { test, expect, Page } from '@playwright/test';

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

const ctrl = (page: Page, fn: string, i = 0) => page.evaluate(`(() => { const c = __h.controller(${i}); return (${fn})(c); })()`);
const style = (page: Page, id: string, key: string, i = 0) =>
  ctrl(page, `(c) => c.xgraph.getStyleCell(c.xgraph.getMxCells()['${id}'], '${key}')`, i);
const label = (page: Page, id: string, i = 0) => ctrl(page, `(c) => c.xgraph.getLabelCell(c.xgraph.getMxCells()['${id}'])`, i);

for (const mode of ['v1', 'v2']) {
  test(`migration of a 0.9.0 panel (dashboard schema ${mode})`, async ({ page }) => {
    const errors = await open(page, `fixture=angular-v1&mode=${mode}&options=0`);
    const o: any = await page.evaluate(() => (window as any).__h.options());
    expect(o.version).toBe('1.0.0');
    expect(o.__angularMigration).toBeUndefined();
    expect(o.rulesData.rulesData.map((r: any) => r.alias)).toEqual(['CPU', 'MEM', 'STATUS']);
    expect(o.flowchartsData.flowcharts[0].xml).toContain('srv1');
    expect(String(await style(page, 'srv1', 'fillColor'))).toMatch(/^#f53636/);
    expect(await label(page, 'srv1')).toBe('Server 1\n90%');
    expect(String(await style(page, 'srv2', 'strokeColor'))).toMatch(/^#f53636/);
    expect(await label(page, 'db')).toBe('KO');
    expect(await ctrl(page, `(c) => c.xgraph.isVisibleCell(c.xgraph.getMxCells()['t1'])`)).toBe(false);
    expect(await ctrl(page, `(c) => !!c.xgraph.getMxCells()['db'].blink`)).toBe(true);
    expect(await ctrl(page, `(c) => c.xgraph.getLink(c.xgraph.getMxCells()['srv2'])`)).toBe('http://example.com/srv2?v=30');
    expect(await label(page, 'host')).toBe('alpha');
    expect(errors).toEqual([]);
  });
}

test('data refresh updates and restores the states', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1&options=0');
  await page.evaluate(() =>
    (window as any).__h.setFrames([
      { refId: 'A', fields: [{ name: 'time', type: 'time', values: [1000, 2000] }, { name: 'cpu_srv1', type: 'number', values: [20, 30] }] },
      {
        refId: 'C',
        fields: [
          { name: 'Time', type: 'time', values: [1000] },
          { name: 'host', type: 'string', values: ['db1'] },
          { name: 'status', type: 'string', values: ['UP'] },
        ],
      },
    ])
  );
  await page.waitForTimeout(300);
  expect(await label(page, 'srv1')).toBe('Server 1\n30%');
  expect(String(await style(page, 'srv1', 'fillColor'))).toMatch(/^#32ac2d/);
  expect(await ctrl(page, `(c) => c.xgraph.isVisibleCell(c.xgraph.getMxCells()['t1'])`)).toBe(true);
  // MEM series disappeared: srv2 restored to its original stroke and link removed
  expect(await style(page, 'srv2', 'strokeColor')).toBe('#82b366');
  expect(await ctrl(page, `(c) => c.xgraph.getLink(c.xgraph.getMxCells()['srv2'])`)).toBeNull();
  expect(await label(page, 'db')).toBe('UP');
  expect(errors).toEqual([]);
});

test('shared crosshair (graph hover)', async ({ page }) => {
  await open(page, 'fixture=angular-v1&options=0');
  await page.evaluate(() => (window as any).__h.hover(1500));
  await page.waitForTimeout(300);
  expect(await label(page, 'srv1')).toBe('Server 1\n20%');
  await page.evaluate(() => (window as any).__h.clearHover());
  await page.waitForTimeout(300);
  expect(await label(page, 'srv1')).toBe('Server 1\n90%');
});

test('dashboard variable in the diagram', async ({ page }) => {
  await open(page, 'fixture=angular-v1&options=0');
  await page.evaluate(() => (window as any).__h.setVariable('host', 'beta'));
  await page.waitForTimeout(500);
  await page.waitForFunction(() => (window as any).__h.controller()?.isReady());
  expect(await label(page, 'host')).toBe('beta');
  expect(await label(page, 'srv1')).toBe('Server 1\n90%');
});

test('tooltip with metrics and graph', async ({ page }) => {
  await open(page, 'fixture=angular-v1&options=0');
  const box = await page.evaluate(() => {
    const c = (window as any).__h.controller();
    const st = c.xgraph.graph.view.getState(c.xgraph.getMxCells()['srv1']);
    const r = c.container.getBoundingClientRect();
    return { x: r.left + st.getCenterX(), y: r.top + st.getCenterY() };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.move(box.x + 2, box.y + 2);
  const tip = page.locator('div.fc-graph-tooltip');
  await expect(tip).toBeVisible({ timeout: 5000 });
  await expect(tip.locator('.tooltip-text')).toContainText('cpu_srv1');
  await expect(tip.locator('.tooltip-value')).toHaveText('90%');
  await expect(tip.locator('.tooltip-level')).toHaveCount(0);
  await expect(tip.locator('.tooltip-dot')).toHaveCount(1);
  await expect(tip.locator('svg.ct-chart-line')).toHaveCount(1);
  // dashed lines of the thresholds of the rule, with their name
  await expect(tip.locator('.fc-threshold-line')).not.toHaveCount(0);
  await expect(tip.locator('.fc-threshold-label').first()).not.toBeEmpty();
  expect((await tip.locator('svg.ct-chart-line').boundingBox())!.height).toBeGreaterThan(100);
  // the labels of the thresholds do not overlap each other
  const boxes = await tip.locator('.fc-threshold-label').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { t: r.top, b: r.bottom };
    })
  );
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      expect(boxes[i].b <= boxes[j].t + 0.5 || boxes[j].b <= boxes[i].t + 0.5).toBe(true);
    }
  }
  await page.screenshot({ path: test.info().outputPath('tooltip.png') });
});

test('tooltip thresholds: close ones are lines, far ones are arrows at the edge; labels do not overlap', async ({ page }) => {
  await open(page, 'fixture=angular-v1&options=0');
  const hover = async () => {
    const box = await page.evaluate(() => {
      const c = (window as any).__h.controller();
      const st = c.xgraph.graph.view.getState(c.xgraph.getMxCells()['srv1']);
      const r = c.container.getBoundingClientRect();
      return { x: r.left + st.getCenterX(), y: r.top + st.getCenterY() };
    });
    await page.mouse.move(box.x, box.y);
    await page.mouse.move(box.x + 2, box.y + 2);
  };
  await page.evaluate(() => {
    const o = (window as any).__h.options();
    // data go from low to 90: 1 and 1000 are far from them, 85 and 86 are close together
    const rules = o.rulesData.rulesData.map((r: any) => (r.alias === 'CPU' ? { ...r, thresholds: [85, 86, 1000], colors: ['#f00', '#fa0', '#0f0', '#00f']} : r));
    (window as any).__h.setOptions({ ...o, rulesData: { rulesData: rules } });
  });
  await page.waitForTimeout(800);
  await hover();
  const tip = page.locator('div.fc-graph-tooltip');
  await expect(tip).toBeVisible({ timeout: 5000 });
  const labels = tip.locator('.fc-threshold-label');
  await expect(labels).toHaveCount(3);
  const texts = await labels.allTextContents();
  expect(texts.some((x) => x.startsWith('▲'))).toBe(true);
  // only the close thresholds are lines
  await expect(tip.locator('.fc-threshold-line')).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath('tooltip2.png') });
  const boxes = await labels.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { t: r.top, b: r.bottom };
    })
  );
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      expect(boxes[i].b <= boxes[j].t + 0.5 || boxes[j].b <= boxes[i].t + 0.5, JSON.stringify(boxes)).toBe(true);
    }
  }
});

test('csv source', async ({ page }) => {
  const errors = await open(page, 'fixture=csv&options=0');
  expect(await ctrl(page, `(c) => c.getCellNames('id').length`)).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});

test('download source with variables', async ({ page }) => {
  const errors = await open(page, 'fixture=download&options=0');
  expect(await label(page, 'srv1')).toBe('Downloaded alpha\n90%');
  expect(errors).toEqual([]);
});

test('two panels with the same cell ids are independent', async ({ page }) => {
  const errors = await open(page, 'fixture=multi&options=0');
  await page.waitForFunction(() => (window as any).__h.controller(1)?.isReady());
  expect(await ctrl(page, `(c) => !!c.xgraph.getMxCells()['db'].blink`, 0)).toBe(true);
  expect(await ctrl(page, `(c) => !!c.xgraph.getMxCells()['db'].blink`, 1)).toBe(true);
  await page.evaluate(() =>
    (window as any).__h.setFrames(
      [{ refId: 'C', fields: [{ name: 'Time', type: 'time', values: [1000] }, { name: 'status', type: 'string', values: ['UP'] }] }],
      1
    )
  );
  await page.waitForTimeout(500);
  // the blink of panel 0 must continue (timers were global in 0.9.0)
  expect(await ctrl(page, `(c) => !!c.xgraph.getMxCells()['db'].blink`, 0)).toBe(true);
  expect(await ctrl(page, `(c) => c.xgraph.timers.timeouts.size > 0`, 0)).toBe(true);
  expect(errors).toEqual([]);
});

test('new panel uses the default diagram', async ({ page }) => {
  const errors = await open(page, 'fixture=new&options=0');
  const o: any = await page.evaluate(() => (window as any).__h.options());
  expect(o.rulesData.rulesData.length).toBe(1);
  expect(await ctrl(page, `(c) => c.getCellNames('id').length`)).toBeGreaterThan(10);
  expect(errors).toEqual([]);
});

test('light theme', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1&theme=light');
  await page.screenshot({ path: test.info().outputPath('light.png') });
  expect(errors).toEqual([]);
});

test('audit F3: downloaded diagram follows dashboard variables', async ({ page }) => {
  await open(page, 'fixture=download&options=0');
  expect(await label(page, 'srv1')).toBe('Downloaded alpha\n90%');
  await page.evaluate(() => (window as any).__h.setVariable('host', 'beta'));
  await page.waitForTimeout(800);
  expect(await label(page, 'srv1')).toBe('Downloaded beta\n90%');
});

test('audit F4: metric values are never executed as code', async ({ page }) => {
  await open(page, 'fixture=angular-v1&options=0');
  await page.evaluate(() => {
    const o = (window as any).__h.options();
    const rules = o.rulesData.rulesData.map((r: any) =>
      r.alias === 'STATUS' ? { ...r, eventData: [{ pattern: 't1', hidden: false, style: 'text', eventOn: -1, value: '${_formated}' }] } : r
    );
    (window as any).__h.setOptions({ ...o, rulesData: { rulesData: rules } });
    (window as any).__h.setFrames([
      {
        refId: 'C',
        fields: [
          { name: 'Time', type: 'time', values: [1000] },
          { name: 'host', type: 'string', values: ['x'] },
          { name: 'status', type: 'string', values: ['[].constructor.constructor("window.__xssEval=1")()'] },
        ],
      },
    ]);
  });
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as any).__xssEval)).toBeUndefined();
  expect(await label(page, 't1')).toBe('[].constructor.constructor("window.__xssEval=1")()');
});

test('audit round 3 M1: a dashboard variable cannot inject code in an event expression', async ({ page }) => {
  const logs: string[] = [];
  page.on('console', (m) => logs.push(m.text()));
  await open(page, 'fixture=angular-v1&options=0');
  await page.evaluate(() => {
    const o = (window as any).__h.options();
    const rules = o.rulesData.rulesData.map((r: any) =>
      r.alias === 'CPU'
        ? { ...r, eventData: [{ pattern: 't1', hidden: false, style: 'text', eventOn: -1, value: "/* it's the host */ '$host' == 'alpha' ? 'A' : 'B'" }] }
        : r
    );
    (window as any).__h.setOptions({ ...o, rulesData: { rulesData: rules } });
  });
  await page.waitForTimeout(500);
  expect(await label(page, 't1')).toBe('A');
  await page.evaluate(() => (window as any).__h.setVariable('host', "'+[].constructor.constructor(`console.log('INJECTED')`)()+'"));
  await page.waitForTimeout(800);
  expect(logs.filter((l) => l.includes('INJECTED') && !l.includes('constructor'))).toEqual([]);
  expect(await label(page, 't1')).toBe('B');
});

async function labelStyle(page: any, text: string) {
  return page.evaluate((t: string) => {
    const el = Array.from(document.querySelectorAll('foreignObject div')).find(
      (e) => (e as HTMLElement).children.length === 0 && e.textContent === t
    ) as HTMLElement | undefined;
    if (!el) {
      return null;
    }
    const cs = getComputedStyle(el);
    return { color: cs.color, bg: cs.backgroundColor };
  }, text);
}

test('user report: default colors follow draw.io dark / Grafana theme (no white label background)', async ({ page }) => {
  const errors = await open(page, 'fixture=zabbix&options=0');
  const edge = await labelStyle(page, '18.4');
  expect(edge).not.toBeNull();
  expect(edge!.color).toBe('rgb(255, 255, 255)');
  expect(edge!.bg).not.toBe('rgb(255, 255, 255)');
  expect((await labelStyle(page, 'FW Fortigate'))!.color).toBe('rgb(255, 255, 255)');
  // light-dark(#111111,#EEEEEE) of recent draw.io
  expect((await labelStyle(page, 'adaptive'))!.color).toBe('rgb(238, 238, 238)');
  expect(errors).toEqual([]);
});

test('default colors "light" keep the 0.9.0 viewer colors', async ({ page }) => {
  const errors = await open(page, 'fixture=zabbix-light&options=0');
  const edge = await labelStyle(page, '18.4');
  expect(edge!.color).toBe('rgb(0, 0, 0)');
  expect(edge!.bg).toBe('rgb(255, 255, 255)');
  expect((await labelStyle(page, 'adaptive'))!.color).toBe('rgb(17, 17, 17)');
  expect(errors).toEqual([]);
});

test('user report: Display name with labels gives one series name per host (Zabbix)', async ({ page }) => {
  const errors = await open(page, 'fixture=zabbix-displayname&options=0');
  const names = await page.evaluate(() => (window as any).__h.controller().getMetricNames());
  expect(names).toEqual(['HOST02: CPU Usage for all process', 'HOST01: CPU Usage for all process']);
  expect(errors).toEqual([]);
});

test('map background: shapes placed on the host coordinates, follow pan/zoom, disable restores', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?fixture=geomap');
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, { timeout: 30000 });
  await expect(page.getByTestId('flowcharting-map')).toBeVisible();
  await expect(page.getByTestId('flowcharting-chart')).toHaveClass(/fc-map-mode/);
  await expect(page.getByTestId('fc-map-status')).toContainText('3 hosts with coordinates, 2 placed on shapes. Without shape: OTHER');
  const info = () =>
    page.evaluate(() => {
      const c = (window as any).__h.controller(0);
      const cells = c.xgraph.getMxCells();
      const center = (id: string) => {
        const g = cells[id].geometry;
        return [g.x + g.width / 2, g.y + g.height / 2];
      };
      return {
        fw: center('fw'),
        sw: center('sw'),
        madrid: c.mapBinding.project(40.4168, -3.7038),
        barcelona: c.mapBinding.project(41.3874, 2.1686),
        scale: c.xgraph.graph.view.scale,
      };
    }) as Promise<any>;
  let i = await info();
  expect(i.scale).toBe(1);
  expect(Math.abs(i.fw[0] - i.madrid[0])).toBeLessThanOrEqual(1);
  expect(Math.abs(i.fw[1] - i.madrid[1])).toBeLessThanOrEqual(1);
  expect(Math.abs(i.sw[0] - i.barcelona[0])).toBeLessThanOrEqual(1);
  // Madrid is south-west of Barcelona
  expect(i.fw[0]).toBeLessThan(i.sw[0]);
  expect(i.fw[1]).toBeGreaterThan(i.sw[1]);

  // the shapes receive the mouse, the empty areas go to the map
  const box = (await page.getByTestId('flowcharting-chart').boundingBox())!;
  const hit = await page.evaluate(([x, y]) => {
    const e = document.elementFromPoint(x, y);
    return { inSvg: !!e?.closest('svg'), inMap: !!e?.closest('[data-testid="flowcharting-map"]') };
  }, [box.x + i.fw[0], box.y + i.fw[1]]);
  expect(hit.inSvg).toBe(true);
  const empty = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid="flowcharting-map"]'), [box.x + 20, box.y + box.height - 60]);
  expect(empty).toBe(true);

  // pan the map: the shapes follow
  await page.mouse.move(box.x + 20, box.y + box.height - 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + box.height - 30, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const p = await info();
  expect(Math.round(p.fw[0] - i.fw[0])).toBeGreaterThanOrEqual(95);
  expect(Math.abs(p.fw[0] - p.madrid[0])).toBeLessThanOrEqual(1);
  // the wheel over a shape zooms the map too
  const onShape = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('svg'), [box.x + p.fw[0], box.y + p.fw[1]]);
  expect(onShape).toBe(true);
  await page.mouse.move(box.x + p.fw[0], box.y + p.fw[1]);
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(600);
  const z = await info();
  expect(z.sw[0] - z.fw[0]).toBeGreaterThan(p.sw[0] - p.fw[0]);
  expect(Math.abs(z.sw[0] - z.barcelona[0])).toBeLessThanOrEqual(1);
  // zoom out with the wheel over the map
  await page.mouse.move(box.x + 20, box.y + box.height - 60);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(800);
  const z2 = await info();
  expect(z2.sw[0] - z2.fw[0]).toBeLessThan(z.sw[0] - z.fw[0]);

  // disable the map: original positions
  await page.getByLabel('Map background').click({ force: true });
  await expect(page.getByTestId('flowcharting-map')).toHaveCount(0);
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => {
    const c = (window as any).__h.controller(0);
    return { x: c.xgraph.getMxCells()['fw'].geometry.x, cls: c.container.className };
  });
  expect(back.x).toBe(300);
  expect(back.cls).not.toContain('fc-map-mode');
  expect(errors).toEqual([]);
});

test('map background: loose edges follow the hosts, moved shapes keep an offset', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?fixture=geomap');
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const state = () =>
    page.evaluate(() => {
      const c = (window as any).__h.controller(0);
      const m = c.xgraph.graph.getModel();
      const cells = c.xgraph.getMxCells();
      const e = cells['loose'];
      const g = cells['fw'].geometry;
      return {
        src: m.getTerminal(e, true)?.id ?? null,
        trg: m.getTerminal(e, false)?.id ?? null,
        points: e.geometry.points ? e.geometry.points.length : 0,
        fw: [g.x + g.width / 2, g.y + g.height / 2],
        madrid: c.mapBinding.project(40.4168, -3.7038),
      };
    }) as Promise<any>;
  let s = await state();
  expect(s.src).toBe('sw');
  expect(s.trg).toBe('fw');
  expect(s.points).toBe(0);

  // move the host shape in "Edit in panel": an offset is saved, the stored position is kept
  await page.getByTestId('fc-edit-in-panel').click();
  const box = (await page.getByTestId('flowcharting-chart').boundingBox())!;
  await page.mouse.move(box.x + s.fw[0], box.y + s.fw[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + s.fw[0] + 50, box.y + s.fw[1] - 30, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForTimeout(500);
  const fc = (await page.evaluate(() => (window as any).__h.options())).flowchartsData.flowcharts[0];
  const off = fc.map.offsets.fw;
  expect(Math.abs(off[0] - 50)).toBeLessThanOrEqual(10);
  expect(Math.abs(off[1] + 30)).toBeLessThanOrEqual(10);
  expect(fc.xml).toMatch(/id="fw"[^>]*>\s*<mxGeometry x="300" y="40"/);
  // the loose end of the edge is still stored
  expect(fc.xml).toContain('as="targetPoint"');
  s = await state();
  expect(Math.abs(s.fw[0] - (s.madrid[0] + off[0]))).toBeLessThanOrEqual(1);
  expect(s.trg).toBe('fw');

  // the offset is kept when the map moves
  await page.mouse.move(box.x + 20, box.y + box.height - 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + box.height - 40, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  s = await state();
  expect(Math.abs(s.fw[0] - (s.madrid[0] + off[0]))).toBeLessThanOrEqual(1);
  expect(Math.abs(s.fw[1] - (s.madrid[1] + off[1]))).toBeLessThanOrEqual(1);

  // reset
  await page.getByRole('button', { name: 'Reset positions' }).click();
  await page.waitForTimeout(300);
  s = await state();
  expect(Math.abs(s.fw[0] - s.madrid[0])).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('map background: host taken from the rule name or a shape property, free shape text', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?fixture=geomap-alias');
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const pos = (id: string, lat: number, lon: number) =>
    page.evaluate(
      ([id, lat, lon]) => {
        const c = (window as any).__h.controller(0);
        const g = c.xgraph.getMxCells()[id as string].geometry;
        const p = c.mapBinding.project(lat, lon);
        return [g.x + g.width / 2 - p[0], g.y + g.height / 2 - p[1]];
      },
      [id, lat, lon] as const
    ) as Promise<number[]>;
  // rule "HOST02" -> shape fw ("Site firewall"), rule "HOST01" -> shape sw ("Switch B")
  await expect(page.getByTestId('fc-map-status')).toContainText('3 hosts with coordinates, 2 placed on shapes. Without shape: OTHER');
  for (const d of await pos('fw', 40.4168, -3.7038)) {
    expect(Math.abs(d)).toBeLessThanOrEqual(1);
  }
  for (const d of await pos('sw', 41.3874, 2.1686)) {
    expect(Math.abs(d)).toBeLessThanOrEqual(1);
  }
  // shape property "host" (draw.io Edit Data)
  await page.getByLabel('Match shapes by').click();
  await page.getByRole('option', { name: 'Shape property' }).click();
  await expect(page.getByTestId('fc-map-status')).toContainText('3 hosts with coordinates, 1 placed on shapes');
  for (const d of await pos('nas', 43.36, -5.84)) {
    expect(Math.abs(d)).toBeLessThanOrEqual(1);
  }
  expect(errors).toEqual([]);
});

test('double line flow animation for both ways, tooltip graph uses the whole width', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?fixture=geomap-flow');
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const paths = () =>
    page.evaluate(() => {
      const c = (window as any).__h.controller(0);
      const st = c.xgraph.graph.view.getState(c.xgraph.getMxCells()['link']);
      return [...st.shape.node.getElementsByTagName('path')].map((p: any) => ({
        anim: getComputedStyle(p).animationName,
        tr: p.getAttribute('transform'),
      }));
    }) as Promise<any[]>;
  let p = await paths();
  expect(p.filter((x) => x.anim === 'mxEdgeFlow').length).toBe(1);
  expect(p.filter((x) => x.anim === 'mxEdgeFlowReverse').length).toBe(1);
  expect(p.filter((x) => x.tr).length).toBe(2);
  // still there after a redraw (map moved)
  const box = (await page.getByTestId('flowcharting-chart').boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height - 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 70, box.y + box.height - 30, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  p = await paths();
  expect(p.filter((x) => x.anim === 'mxEdgeFlowReverse').length).toBe(1);

  // tooltip: graph as wide as the tooltip content, thin line, series name under the label
  const s: any = await page.evaluate(() => {
    const c = (window as any).__h.controller(0);
    const g = c.xgraph.getMxCells()['fw'].geometry;
    return { x: g.x + g.width / 2, y: g.y + g.height / 2 };
  });
  await page.mouse.move(box.x + s.x, box.y + s.y);
  await page.mouse.move(box.x + s.x + 3, box.y + s.y + 2);
  const tip = page.locator('div.fc-graph-tooltip').first();
  await expect(tip).toBeVisible();
  await expect(tip.locator('.tooltip-serie').first()).toHaveText('CPU Usage for all process');
  await expect(tip.locator('.tooltip-host').first()).toHaveText(/HOST02|HOST01/);
  const sizes = await page.evaluate(() => {
    const metric = document.querySelector('div.fc-graph-tooltip .tooltip-metric')!.getBoundingClientRect();
    const svg = document.querySelector('div.fc-graph-tooltip .tooltip-graph svg')!.getBoundingClientRect();
    const line = document.querySelector('div.fc-graph-tooltip .ct-line') as SVGGraphicsElement;
    return {
      metric: metric.width,
      svg: svg.width,
      svgLeft: svg.left - metric.left,
      stroke: getComputedStyle(line).strokeWidth,
      lineWidth: line.getBoundingClientRect().width,
      align: getComputedStyle(document.querySelector('div.fc-graph-tooltip')!).textAlign,
    };
  });
  // the line spans the whole graph (drawn again at the final width of the tooltip)
  expect(sizes.lineWidth).toBeGreaterThan(sizes.svg * 0.95);
  expect(sizes.align).toBe('left');
  expect(Math.abs(sizes.svg - sizes.metric)).toBeLessThanOrEqual(1);
  expect(sizes.svgLeft).toBeLessThanOrEqual(1);
  expect(sizes.stroke).toBe('1.5px');
  expect(errors).toEqual([]);
});

test('audit 9 M1: the map is frozen while editing, the saved offset is the drag', async ({ page }) => {
  await page.goto('/?fixture=geomap');
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, { timeout: 30000 });
  await page.waitForTimeout(400);
  const info = () =>
    page.evaluate(() => {
      const c = (window as any).__h.controller(0);
      const g = c.xgraph.getMxCells()['fw'].geometry;
      return { fw: [g.x + g.width / 2, g.y + g.height / 2], madrid: c.mapBinding.project(40.4168, -3.7038) };
    }) as Promise<any>;
  await page.getByTestId('fc-edit-in-panel').click();
  const s = await info();
  const box = (await page.getByTestId('flowcharting-chart').boundingBox())!;
  // wheel and drag over the map while editing: the view does not change
  await page.mouse.move(box.x + 30, box.y + box.height - 60);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(600);
  expect((await info()).madrid).toEqual(s.madrid);
  await page.mouse.move(box.x + s.fw[0], box.y + s.fw[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + s.fw[0] + 50, box.y + s.fw[1] - 30, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForTimeout(500);
  const off = (await page.evaluate(() => (window as any).__h.options())).flowchartsData.flowcharts[0].map.offsets.fw;
  expect(Math.abs(off[0] - 50)).toBeLessThanOrEqual(10);
  expect(Math.abs(off[1] + 30)).toBeLessThanOrEqual(10);
  // the map moves again after the edition
  await page.mouse.move(box.x + 30, box.y + box.height - 60);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(600);
  expect((await info()).madrid).not.toEqual(s.madrid);
});

test('audit 9 M2: the XYZ attribution is text, not HTML', async ({ page }) => {
  await page.goto('/?fixture=geomap');
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, { timeout: 30000 });
  await page.evaluate(() => {
    const h = (window as any).__h;
    const o = JSON.parse(JSON.stringify(h.options()));
    o.flowchartsData.flowcharts[0].map.provider = 'xyz';
    o.flowchartsData.flowcharts[0].map.xyzUrl = 'http://localhost:3999/none/{z}/{x}/{y}.png';
    o.flowchartsData.flowcharts[0].map.xyzAttribution = '<img src=x onerror="window.__pwned=1"><a href="javascript:alert(1)">Tiles</a> &copy; Example';
    h.setOptions(o);
  });
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined();
  await expect(page.locator('.ol-attribution li').first()).toContainText('Tiles © Example');
  expect(await page.locator('.ol-attribution a[href^="javascript"]').count()).toBe(0);
});

test('audit 9 m1: labels with [[var]] are not editable in the panel', async ({ page }) => {
  await page.goto('/?fixture=angular-v1');
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, { timeout: 30000 });
  await page.evaluate(() => {
    const h = (window as any).__h;
    const o = JSON.parse(JSON.stringify(h.options()));
    const fc = o.flowchartsData.flowcharts[0];
    fc.xml = fc.xml.replace('value="$host"', 'value="Host [[host]]"');
    h.setOptions(o);
  });
  await page.waitForTimeout(800);
  await page.getByTestId('fc-edit-in-panel').click();
  const editable = await page.evaluate(() => {
    const c = (window as any).__h.controller(0);
    return c.xgraph.graph.isCellEditable(c.xgraph.getMxCells()['host']);
  });
  expect(editable).toBe(false);
});

test('audit 10: an edition cancelled by a reload shows a notice that does not block the map', async ({ page }) => {
  await page.goto('/?fixture=geomap');
  await page.waitForFunction(() => (window as any).__harnessReady && (window as any).__h.controller()?.isReady(), null, { timeout: 30000 });
  await page.waitForTimeout(400);
  await page.getByTestId('fc-edit-in-panel').click();
  await page.evaluate(() => {
    const h = (window as any).__h;
    const o = JSON.parse(JSON.stringify(h.options()));
    o.flowchartsData.flowcharts[0].xml = o.flowchartsData.flowcharts[0].xml.replace('Switch B', 'Switch B 2').replace('host01 ', 'host01  ');
    h.setOptions(o);
  });
  await expect(page.getByTestId('flowcharting-edit-notice')).toContainText('cancelled');
  await expect(page.getByTestId('flowcharting-edit-banner')).toHaveCount(0);
  const proj = () => page.evaluate(() => (window as any).__h.controller(0).mapBinding.project(40.4168, -3.7038)) as Promise<number[]>;
  const before = await proj();
  const nb = (await page.getByTestId('flowcharting-edit-notice').boundingBox())!;
  await page.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(600);
  expect(await proj()).not.toEqual(before);
});

test('audit 12 m1: Avg/Max of the tooltip are those of the whole series with the shared crosshair', async ({ page }) => {
  const errors = await open(page, 'fixture=angular-v1&options=0');
  await page.evaluate(() => (window as any).__h.hover(2000));
  await page.waitForTimeout(300);
  const box = await page.evaluate(() => {
    const c = (window as any).__h.controller();
    const st = c.xgraph.graph.view.getState(c.xgraph.getMxCells()['srv1']);
    const r = c.container.getBoundingClientRect();
    return { x: r.left + st.getCenterX(), y: r.top + st.getCenterY() };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.move(box.x + 2, box.y + 2);
  const tip = page.locator('div.fc-graph-tooltip');
  await expect(tip).toBeVisible({ timeout: 5000 });
  await expect(tip.locator('.tooltip-value')).toHaveText('60%');
  await expect(tip.locator('.tooltip-foot')).toContainText('Avg 57% · Max 90%');
  expect(errors).toEqual([]);
});
