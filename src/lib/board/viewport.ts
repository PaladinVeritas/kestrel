import { clamp } from './connectorPath';

export interface ViewportState {
  x: number;
  y: number;
  zoom: number;
}

export function clampZoom(zoom: number): number {
  return clamp(zoom, 0.25, 1.75);
}

/** Zoom by `delta` while keeping the centre of the host element fixed. */
export function zoomAroundCenter(
  vp: ViewportState,
  delta: number,
  host: { width: number; height: number },
): ViewportState {
  const zoom = clampZoom(vp.zoom + delta);
  const s = zoom / vp.zoom;
  return {
    x: host.width / 2 - (host.width / 2 - vp.x) * s,
    y: host.height / 2 - (host.height / 2 - vp.y) * s,
    zoom,
  };
}
