import XGraph from '../core/graph';

/** Minimal mxGraph stand-in: only what XGraph.initGraph and the zoom/pan handlers use */
class FakeGraph {
  view = {
    scale: 1,
    translate: { x: 0, y: 0 },
    scaleAndTranslate(this: any, s: number, x: number, y: number) {
      this.scale = s;
      this.translate = { x, y };
    },
  };
  cellRenderer = { redraw: () => undefined };
  tooltipHandler = { hideTooltip: jest.fn() };
  click = () => undefined;
  dblClick = () => undefined;
  setPanning() {}
  isEditing() {
    return false;
  }
  isZoomWheelEvent(evt: WheelEvent) {
    return evt.ctrlKey || evt.altKey || evt.metaKey;
  }
  zoomActual() {}
  destroy() {}
}

function makeGraph() {
  (window as any).Graph = FakeGraph;
  const container = document.createElement('div');
  document.body.appendChild(container);
  container.matches = () => true; // jsdom does not support :hover
  (container as any).setPointerCapture = jest.fn();
  (container as any).releasePointerCapture = jest.fn();
  const xg = new XGraph(container, 'xml', '<mxGraphModel><root/></mxGraphModel>', null);
  return { xg, container, g: xg.graph as FakeGraph };
}

function key(type: 'keydown' | 'keyup', code = 'Space', target: Element = document.body) {
  const e = new KeyboardEvent(type, { code, key: code === 'Space' ? ' ' : code, bubbles: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
}

function pointer(container: HTMLElement, type: string, x: number, y: number) {
  const e = new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }) as any;
  e.pointerId = 1;
  e.pointerType = 'mouse';
  container.dispatchEvent(e);
  return e;
}

describe('zoom with the wheel', () => {
  it('without Ctrl does nothing by default and zooms when plainWheelZoom is set', () => {
    const { xg, container, g } = makeGraph();
    const wheel = () => {
      const e = new WheelEvent('wheel', { deltaY: -100, clientX: 10, clientY: 10, cancelable: true, bubbles: true });
      container.dispatchEvent(e);
      return e;
    };
    expect(wheel().defaultPrevented).toBe(false);
    expect(g.view.scale).toBe(1);
    xg.plainWheelZoom = true;
    const e = wheel();
    expect(e.defaultPrevented).toBe(true);
    expect(g.view.scale).toBeGreaterThan(1);
    xg.destroyGraph();
  });

  it('with Ctrl zooms as before', () => {
    const { xg, container, g } = makeGraph();
    container.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, cancelable: true, bubbles: true }));
    expect(g.view.scale).toBeGreaterThan(1);
    xg.destroyGraph();
  });

  it('a horizontal wheel does not zoom in plain mode', () => {
    const { xg, container, g } = makeGraph();
    xg.plainWheelZoom = true;
    container.dispatchEvent(new WheelEvent('wheel', { deltaX: 50, deltaY: 0, cancelable: true, bubbles: true }));
    expect(g.view.scale).toBe(1);
    xg.destroyGraph();
  });
});

describe('pan with SPACE + drag', () => {
  it('moves the view while SPACE is held and stops on release', () => {
    const { xg, container, g } = makeGraph();
    g.view.scaleAndTranslate(2, 10, 20);
    const down = key('keydown');
    expect(down.defaultPrevented).toBe(true);
    expect(container.classList.contains('fc-space-pan')).toBe(true);
    pointer(container, 'pointerdown', 100, 100);
    expect(container.classList.contains('fc-panning')).toBe(true);
    pointer(container, 'pointermove', 140, 80);
    // 40 px right and 20 px up at scale 2
    expect(g.view.translate).toEqual({ x: 30, y: 10 });
    expect(g.view.scale).toBe(2);
    pointer(container, 'pointermove', 100, 100);
    expect(g.view.translate).toEqual({ x: 10, y: 20 });
    pointer(container, 'pointerup', 100, 100);
    expect(container.classList.contains('fc-panning')).toBe(false);
    pointer(container, 'pointermove', 300, 300);
    expect(g.view.translate).toEqual({ x: 10, y: 20 });
    key('keyup');
    expect(container.classList.contains('fc-space-pan')).toBe(false);
    expect(xg.userZoomed).toBe(true);
    xg.destroyGraph();
  });

  it('blocks the mouse events of the diagram while SPACE is held, and not otherwise', () => {
    const { xg, container } = makeGraph();
    const seen: string[] = [];
    container.addEventListener('mousedown', () => seen.push('mousedown'));
    container.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(seen).toEqual(['mousedown']);
    key('keydown');
    container.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(seen).toEqual(['mousedown']);
    key('keyup');
    container.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(seen).toEqual(['mousedown', 'mousedown']);
    xg.destroyGraph();
  });

  it('ignores SPACE typed in an input, with the pointer outside, in map mode or with modifiers', () => {
    const { xg, container, g } = makeGraph();
    const input = document.createElement('input');
    document.body.appendChild(input);
    expect(key('keydown', 'Space', input).defaultPrevented).toBe(false);
    expect(container.classList.contains('fc-space-pan')).toBe(false);
    container.matches = () => false;
    expect(key('keydown').defaultPrevented).toBe(false);
    container.matches = () => true;
    xg.mapMode = true;
    expect(key('keydown').defaultPrevented).toBe(false);
    xg.mapMode = false;
    const ctrl = new KeyboardEvent('keydown', { code: 'Space', key: ' ', ctrlKey: true, cancelable: true, bubbles: true });
    document.body.dispatchEvent(ctrl);
    expect(ctrl.defaultPrevented).toBe(false);
    pointer(container, 'pointerdown', 0, 0);
    pointer(container, 'pointermove', 50, 50);
    expect(g.view.translate).toEqual({ x: 0, y: 0 });
    xg.destroyGraph();
  });

  it('removes its listeners on destroy', () => {
    const { xg, container } = makeGraph();
    xg.destroyGraph();
    key('keydown');
    expect(container.classList.contains('fc-space-pan')).toBe(false);
  });
});

describe('view toolbar methods', () => {
  it('zoomStep zooms in/out around the center and marks the view as changed', () => {
    const { xg, g } = makeGraph();
    xg.zoomStep(true);
    expect(g.view.scale).toBeGreaterThan(1);
    expect(xg.userZoomed).toBe(true);
    xg.zoomStep(false);
    xg.zoomStep(false);
    expect(g.view.scale).toBeLessThan(1);
    xg.destroyGraph();
  });

  it('zoomStep does nothing in map mode', () => {
    const { xg, g } = makeGraph();
    xg.mapMode = true;
    xg.zoomStep(true);
    expect(g.view.scale).toBe(1);
    expect(xg.userZoomed).toBe(false);
    xg.destroyGraph();
  });

  it('resetView restores the view like ESC, and only when the user changed it', () => {
    const { xg } = makeGraph();
    const apply = jest.spyOn(xg, 'applyGraph').mockImplementation(() => xg);
    xg.resetView();
    expect(apply).not.toHaveBeenCalled();
    xg.zoomStep(true);
    xg.resetView();
    expect(apply).toHaveBeenCalledTimes(1);
    expect(xg.userZoomed).toBe(false);
    expect(xg.cumulativeZoomFactor).toBe(1);
    xg.zoomStep(true);
    key('keydown', 'Escape');
    expect(apply).toHaveBeenCalledTimes(2);
    xg.destroyGraph();
  });
});
