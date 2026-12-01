import OlMap from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import OSM from 'ol/source/OSM';
import XYZ from 'ol/source/XYZ';
import Google from 'ol/source/Google';
import Control from 'ol/control/Control';
import { defaults as defaultControls } from 'ol/control/defaults';
import { fromLonLat, toLonLat } from 'ol/proj';
import { boundingExtent } from 'ol/extent';
import 'ol/ol.css';
import type { TMapOptions } from '../types';
import type { GeoPoint } from './geo';
import { utils } from './globals';
import { t } from '../i18n';

/** Google requires its logo on maps using its tiles */
class GoogleLogoControl extends Control {
  constructor() {
    const element = document.createElement('img');
    element.src = 'https://developers.google.com/static/maps/documentation/images/google_on_white.png';
    element.alt = 'Google';
    element.style.pointerEvents = 'none';
    element.style.position = 'absolute';
    element.style.bottom = '6px';
    element.style.left = '6px';
    element.style.height = '18px';
    super({ element });
  }
}

/** Background map of the panel (OpenLayers) */
export class GeoMap {
  map: OlMap;
  error: string | null = null;
  private layer: TileLayer;
  private providerKey = '';
  private logo: Control | null = null;
  private destroyed = false;

  constructor(target: HTMLElement, private onRender: () => void, private onStatus: () => void) {
    this.layer = new TileLayer();
    this.map = new OlMap({
      target,
      layers: [this.layer],
      view: new View({ center: fromLonLat([-3.7, 40.4]), zoom: 5 }),
      controls: defaultControls({ rotate: false, attributionOptions: { collapsible: true } }),
    });
    this.map.on('postrender', () => {
      if (!this.destroyed) {
        this.onRender();
      }
    });
  }

  setProvider(m: TMapOptions) {
    const key = JSON.stringify([m.provider, m.googleKey, m.googleType, m.xyzUrl, m.xyzAttribution]);
    if (key === this.providerKey) {
      return;
    }
    this.providerKey = key;
    this.error = null;
    if (this.logo) {
      this.map.removeControl(this.logo);
      this.logo = null;
    }
    if (m.provider === 'google') {
      if (!m.googleKey) {
        this.layer.setSource(null);
        this.error = t('Google Maps: API key missing (Map Tiles API)');
      } else {
        const source = new Google({
          key: m.googleKey,
          mapType: m.googleType,
          language: navigator.language || 'en-US',
          region: (navigator.language || 'en-US').split('-')[1] || 'US',
          scale: 'scaleFactor2x',
          highDpi: true,
          // a network error (proxy, CSP connect-src...) becomes an error state of the source
          fetchSessionToken: async (url: string, config: RequestInit) => {
            try {
              return await fetch(url, config);
            } catch (e: any) {
              const message = `unable to reach tile.googleapis.com (${e && e.message ? e.message : e}); check the network and the CSP connect-src`;
              return new Response(JSON.stringify({ error: { message } }), { status: 503 });
            }
          },
        });
        source.on('change', () => {
          // a late answer of a previous provider must not set the error of the current one
          if (this.destroyed || this.layer.getSource() !== source) {
            return;
          }
          if (source.getState() === 'error') {
            const err: any = source.getError();
            this.error = `Google Maps: ${err && err.message ? err.message : t('unable to create the session (check the API key and that the Map Tiles API is enabled)')}`;
            this.onStatus();
          }
        });
        this.layer.setSource(source);
        this.logo = new GoogleLogoControl();
        this.map.addControl(this.logo);
      }
    } else if (m.provider === 'xyz') {
      if (!m.xyzUrl) {
        this.layer.setSource(null);
        this.error = t('Tile URL missing');
      } else {
        // OpenLayers renders attributions as HTML: the text typed in the panel is escaped
        // text of the attribution (entities kept, tags dropped), escaped again because OpenLayers renders HTML
        const text = m.xyzAttribution ? new DOMParser().parseFromString(m.xyzAttribution, 'text/html').body.textContent ?? '' : '';
        this.layer.setSource(new XYZ({ url: m.xyzUrl, attributions: text ? utils.escapeHtml(text) : undefined }));
      }
    } else {
      this.layer.setSource(new OSM());
    }
    this.onStatus();
  }

  /** Pixel of a coordinate in the map (null before the first render) */
  project(lat: number, lon: number): [number, number] | null {
    const px = this.map.getPixelFromCoordinate(fromLonLat([lon, lat]));
    return px ? [px[0], px[1]] : null;
  }

  fit(points: GeoPoint[]) {
    const view = this.map.getView();
    if (points.length === 0) {
      return;
    }
    if (points.length === 1) {
      view.setCenter(fromLonLat([points[0].lon, points[0].lat]));
      view.setZoom(12);
      return;
    }
    const extent = boundingExtent(points.map((p) => fromLonLat([p.lon, p.lat])));
    const size = this.map.getSize();
    const pad = size ? Math.min(80, Math.round(Math.min(size[0], size[1]) / 6)) : 60;
    view.fit(extent, { padding: [pad, pad, pad, pad], maxZoom: 16, size });
  }

  setView(lat: number, lon: number, zoom: number) {
    const view = this.map.getView();
    view.setCenter(fromLonLat([lon, lat]));
    view.setZoom(zoom);
  }

  getView(): { lat: number; lon: number; zoom: number } | null {
    const view = this.map.getView();
    const center = view.getCenter();
    if (!center) {
      return null;
    }
    const [lon, lat] = toLonLat(center);
    const round = (n: number) => Math.round(n * 1e5) / 1e5;
    return { lat: round(lat), lon: round(lon), zoom: Math.round((view.getZoom() ?? 0) * 100) / 100 };
  }

  /** Zoom with the wheel over a shape of the diagram (the wheel over the map is handled by OpenLayers) */
  zoomAt(deltaY: number, clientX: number, clientY: number) {
    const view = this.map.getView();
    const zoom = view.getZoom();
    if (zoom === undefined || deltaY === 0) {
      return;
    }
    const pixel = this.map.getEventPixel({ clientX, clientY } as any);
    const anchor = this.map.getCoordinateFromPixel(pixel);
    view.cancelAnimations();
    view.animate({ zoom: zoom + (deltaY < 0 ? 0.5 : -0.5), anchor, duration: 150 });
  }

  /** pan/zoom with the mouse (disabled while the diagram is edited in the panel) */
  setInteractive(active: boolean) {
    this.map.getInteractions().forEach((i) => i.setActive(active));
  }

  render() {
    this.map.render();
  }

  updateSize() {
    this.map.updateSize();
  }

  destroy() {
    this.destroyed = true;
    this.map.setTarget(undefined);
    this.map.dispose();
  }
}
