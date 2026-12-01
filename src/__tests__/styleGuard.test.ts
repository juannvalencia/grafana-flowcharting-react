import XGraph from '../core/graph';

/** Minimal mxGraph stand-in that records the calls to setCellStyles */
class FakeGraph {
  view = { scale: 1, translate: { x: 0, y: 0 }, scaleAndTranslate() {}, getState: () => null };
  cellRenderer = { redraw: () => undefined };
  tooltipHandler = { hideTooltip: jest.fn() };
  click = () => undefined;
  dblClick = () => undefined;
  setCellStyles = jest.fn();
  setPanning() {}
  isEditing() {
    return false;
  }
  isZoomWheelEvent() {
    return false;
  }
  zoomActual() {}
  destroy() {}
}

function makeGraph() {
  (window as any).Graph = FakeGraph;
  const container = document.createElement('div');
  document.body.appendChild(container);
  container.matches = () => true;
  const xg = new XGraph(container, 'xml', '<mxGraphModel><root/></mxGraphModel>', null);
  return { xg, g: xg.graph as unknown as FakeGraph };
}

const cell: any = { id: 'c1' };

describe('style values are never written with a ";" (audit 12, M1)', () => {
  it('ignores a text value that would inject new style keys', () => {
    const { xg, g } = makeGraph();
    xg.setStyleCell(cell, 'shape', 'cloud;image=http://attacker.invalid/p.svg');
    expect(g.setCellStyles).not.toHaveBeenCalled();
  });

  it('ignores an injecting color value, animated or not', () => {
    const { xg, g } = makeGraph();
    xg.setColorAnimCell(cell, 'fillColor', 'red;shape=image;image=http://attacker.invalid/p.svg');
    expect(g.setCellStyles).not.toHaveBeenCalled();
  });

  it('keeps writing normal values', () => {
    const { xg, g } = makeGraph();
    xg.setStyleCell(cell, 'rotation', 45);
    xg.setStyleCell(cell, 'image', 'https://example.com/a.svg?x=1');
    xg.setStyleCell(cell, 'fillColor', 'none');
    expect(g.setCellStyles).toHaveBeenCalledTimes(3);
    expect(g.setCellStyles).toHaveBeenCalledWith('rotation', 45, [cell]);
  });
});

describe('colors that chroma does not know (audit 12, m7)', () => {
  let errorSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it.each(['none', 'default', 'inherit', 'light-dark(#000000,#4B7333)'])('writes the draw.io value %s without errors', (value) => {
    const { xg, g } = makeGraph();
    xg.setColorAnimCell(cell, 'fillColor', value);
    expect(g.setCellStyles).toHaveBeenCalledWith('fillColor', value, [cell]);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('ignores an invalid color with one warning', () => {
    const { xg, g } = makeGraph();
    xg.setColorAnimCell(cell, 'fillColor', 'not a color');
    xg.setColorAnimCell(cell, 'fillColor', 'not a color');
    expect(g.setCellStyles).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('restores the color of the diagram as it was', () => {
    const { xg, g } = makeGraph();
    xg.setColorAnimCell(cell, 'fillColor', 'unknown-keyword', true);
    xg.setColorAnimCell(cell, 'strokeColor', null, true);
    expect(g.setCellStyles).toHaveBeenNthCalledWith(1, 'fillColor', 'unknown-keyword', [cell]);
    expect(g.setCellStyles).toHaveBeenNthCalledWith(2, 'strokeColor', null, [cell]);
  });

  it('writes valid colors as hexadecimal', () => {
    const { xg, g } = makeGraph();
    xg.setColorAnimCell(cell, 'fillColor', 'red');
    expect(g.setCellStyles).toHaveBeenCalledWith('fillColor', '#ff0000', [cell]);
  });
});
