import { CONSTANTS, log } from './globals';

declare let __webpack_public_path__: string;

const PLUGIN_ID = 'flowcharting-react-panel';

/** Absolute URL of the plugin public folder, with a trailing slash */
export function getPluginBasePath(): string {
  let base = '';
  try {
    base = typeof __webpack_public_path__ === 'string' ? __webpack_public_path__ : '';
  } catch (e) {
    base = '';
  }
  if (!base) {
    base = `public/plugins/${PLUGIN_ID}/`;
  }
  try {
    base = new URL(base, document.baseURI).href;
  } catch (e) {
    // keep relative
  }
  return base.endsWith('/') ? base : base + '/';
}

export const paths = {
  root: () => getPluginBasePath(),
  drawio: () => `${getPluginBasePath()}libs/drawio/`,
  mxBase: () => `${getPluginBasePath()}libs/drawio/mxgraph/`,
  mxResource: () => `${getPluginBasePath()}libs/drawio/mxgraph/css/`,
  mxImage: () => `${getPluginBasePath()}libs/drawio/mxgraph/images/`,
  stencils: () => `${getPluginBasePath()}libs/drawio/stencils/`,
  shapes: () => `${getPluginBasePath()}libs/drawio/shapes/`,
  styles: () => `${getPluginBasePath()}libs/drawio/styles/`,
  static: () => `${getPluginBasePath()}static/`,
};

function preInitGlobalVars() {
  const w: any = window;
  w.BASE_PATH = paths.mxBase();
  w.RESOURCES_PATH = paths.mxResource();
  w.RESOURCE_BASE = paths.mxResource();
  w.STENCIL_PATH = paths.stencils();
  w.SHAPES_PATH = paths.shapes();
  w.IMAGE_PATH = paths.mxImage();
  w.STYLE_PATH = paths.styles();
  w.CSS_PATH = paths.styles();
  w.mxLanguages = ['en'];
  w.DRAWIO_BASE_URL = paths.drawio();
  w.DRAWIO_VIEWER_URL = paths.drawio() + 'js/viewer.min.js';
  w.DRAW_MATH_URL = paths.drawio() + 'math/';
  w.DRAWIO_CONFIG = null;
  const urlParams: Record<string, string> = w.urlParams || {};
  w.urlParams = urlParams;
  urlParams['sync'] = 'none';
  urlParams['lightbox'] = '1';
  urlParams['nav'] = '1';
  urlParams['local'] = '1';
  urlParams['embed'] = '1';
  w.mxImageBasePath = paths.mxImage();
  w.mxBasePath = paths.mxBase();
  w.mxLoadStylesheets = true;
  w.mxLanguage = 'en';
  w.mxLoadResources = true;
}

function postInitGlobalVars() {
  const w: any = window;
  w.mxClient.mxBasePath = paths.mxBase();
  w.mxClient.mxImageBasePath = paths.mxImage();
  w.mxClient.mxLoadResources = true;
  w.mxClient.mxLanguage = 'en';
  w.mxClient.mxLoadStylesheets = true;
  w.VSD_CONVERT_URL = null;
  w.EMF_CONVERT_URL = null;
  w.ICONSEARCH_PATH = null;
}

/* Port of libs/Graph_custom.js without jQuery (Grafana no longer provides $.fn.place_tt) */
function applyGraphCustom() {
  const w: any = window;
  const { mxTooltipHandler, mxUtils, mxEvent, Graph } = w;

  mxTooltipHandler.prototype.delay = CONSTANTS.CONF_TOOLTIPS_DELAY;

  mxTooltipHandler.prototype.init = function () {
    if (this.div === null || this.div === undefined) {
      this.div = document.createElement('div');
      // own class only: the legacy Grafana class graph-tooltip centers and limits the content
      this.div.className = 'fc-graph-tooltip';
      this.div.style.visibility = 'hidden';
      this.div.style.position = 'fixed';
      this.div.style.zIndex = '10000';
      document.body.appendChild(this.div);
      mxEvent.addGestureListeners(
        this.div,
        mxUtils.bind(this, function (this: any) {
          this.hideTooltip();
        })
      );
    }
  };

  mxTooltipHandler.prototype.show = function (tip: any, x: number, y: number) {
    if (this.destroyed || tip == null || tip.length === 0) {
      return;
    }
    if (this.div == null) {
      this.init();
    }
    if (!mxUtils.isNode(tip)) {
      this.div.innerHTML = String(tip).replace(/\n/g, '<br>');
    } else {
      this.div.innerHTML = '';
      this.div.appendChild(tip);
    }
    // x/y are client coordinates (mxEvent.getClientX/Y); the tooltip is position:fixed
    this.div.style.left = `${x + 20}px`;
    this.div.style.top = `${y}px`;
    this.div.style.visibility = '';
    // keep it inside the viewport
    const rect = this.div.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
      this.div.style.left = `${Math.max(0, x - rect.width - 20)}px`;
    }
    if (rect.bottom > window.innerHeight) {
      this.div.style.top = `${Math.max(0, window.innerHeight - rect.height - 5)}px`;
    }
    // the charts are drawn before the tooltip has its final width: draw them again at that width
    this.div.querySelectorAll('.ct-chart').forEach((el: any) => {
      try {
        el.__chartist__?.update();
      } catch (e) {
        // ignore
      }
    });
  };

  mxTooltipHandler.prototype.hideTooltip = function () {
    if (this.div != null) {
      this.div.style.visibility = 'hidden';
      this.div.innerHTML = '';
    }
  };

  const originalDestroy = mxTooltipHandler.prototype.destroy;
  mxTooltipHandler.prototype.destroy = function () {
    const div = this.div;
    if (originalDestroy) {
      originalDestroy.apply(this, arguments);
    }
    if (div && div.parentNode) {
      div.parentNode.removeChild(div);
    }
    this.div = null;
  };

  Graph.prototype.getTooltipForCell = function (cell: any) {
    let hasTips = false;
    const div = document.createElement('div');
    if (mxUtils.isNode(cell.value)) {
      let tmp = cell.value.getAttribute('tooltip');
      if (tmp != null) {
        hasTips = true;
        if (this.isReplacePlaceholders(cell)) {
          tmp = this.replacePlaceholders(cell, tmp);
        }
        const ttDiv = document.createElement('div');
        ttDiv.className = 'tooltip-text';
        ttDiv.innerHTML = this.sanitizeHtml(tmp);
        div.appendChild(ttDiv);
      }
      const ignored = (this.builtInProperties || []).concat(['link']);
      const attrs = cell.value.attributes;
      const temp: Array<{ name: string; value: string }> = [];
      for (let i = 0; i < attrs.length; i++) {
        if (mxUtils.indexOf(ignored, attrs[i].nodeName) < 0 && attrs[i].nodeValue.length > 0) {
          temp.push({ name: attrs[i].nodeName, value: attrs[i].nodeValue });
        }
      }
      temp.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      if (temp.length > 0) {
        hasTips = true;
        const attrDiv = document.createElement('div');
        let attrString = '';
        for (let i = 0; i < temp.length; i++) {
          attrString += '<b>' + mxUtils.htmlEntities(temp[i].name) + ':</b> ' + mxUtils.htmlEntities(temp[i].value) + '\n';
        }
        attrDiv.innerHTML = attrString.replace(/\n/g, '<br>');
        div.appendChild(attrDiv);
      }
    }
    if (cell.GF_tooltipHandler != null) {
      const gfDiv = cell.GF_tooltipHandler.getDiv(div);
      if (gfDiv !== null) {
        hasTips = true;
      }
    }
    return hasTips ? div : '';
  };
}

let loadingPromise: Promise<void> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.src = src;
    script.async = false;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Unable to load ${src}`));
    document.head.appendChild(script);
  });
}

export function isDrawioLoaded(): boolean {
  const w: any = window;
  return w.mxGraph !== undefined && w.Graph !== undefined && w.__flowchartingCustomized === true;
}

/**
 * Loads draw.io viewer (mxGraph + Graph + shapes) once for all panels.
 */
export function loadDrawio(): Promise<void> {
  const w: any = window;
  if (isDrawioLoaded()) {
    return Promise.resolve();
  }
  if (loadingPromise) {
    return loadingPromise;
  }
  loadingPromise = (async () => {
    if (w.mxGraph === undefined) {
      preInitGlobalVars();
      await loadScript(`${paths.drawio()}js/viewer.min.js`);
      if (w.mxGraph === undefined || w.Graph === undefined) {
        throw new Error('draw.io viewer loaded but mxGraph is not defined');
      }
    }
    postInitGlobalVars();
    applyGraphCustom();
    w.__flowchartingCustomized = true;
    log.info('draw.io viewer loaded', w.mxClient && w.mxClient.VERSION);
  })().catch((error) => {
    loadingPromise = null;
    throw error;
  });
  return loadingPromise;
}
