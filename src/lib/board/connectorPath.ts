export interface CardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ConnectorGeometry {
  d: string;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  mx: number;
  my: number;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

/** Clean radial spoke from a rectangular hub boundary to a circular medallion rim. */
export function buildRadialSpokeToCircle(
  hubRect: CardRect,
  circleRect: CardRect,
): ConnectorGeometry {
  const fcx = hubRect.x + hubRect.width / 2;
  const fcy = hubRect.y + hubRect.height / 2;
  const tcx = circleRect.x + circleRect.width / 2;
  const tcy = circleRect.y + circleRect.height / 2;
  const dx = tcx - fcx;
  const dy = tcy - fcy;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;

  const hw = hubRect.width / 2;
  const hh = hubRect.height / 2;
  const tx = Math.abs(ux) > 1e-6 ? hw / Math.abs(ux) : Infinity;
  const ty = Math.abs(uy) > 1e-6 ? hh / Math.abs(uy) : Infinity;
  const t = Math.min(tx, ty);

  const sx = fcx + ux * t;
  const sy = fcy + uy * t;
  const r = Math.min(circleRect.width, circleRect.height) / 2 + 2;
  const ex = tcx - ux * r;
  const ey = tcy - uy * r;

  return {
    d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    sx,
    sy,
    ex,
    ey,
    mx: (sx + ex) / 2,
    my: (sy + ey) / 2,
  };
}

/** Organic radial-tangent cubic bezier between two concentric circular orbs. */
export function buildRadialCircleBranchPath(
  from: CardRect,
  to: CardRect,
  center: { cx: number; cy: number },
): ConnectorGeometry {
  const fcx = from.x + from.width / 2;
  const fcy = from.y + from.height / 2;
  const tcx = to.x + to.width / 2;
  const tcy = to.y + to.height / 2;

  const a1 = Math.atan2(fcy - center.cy, fcx - center.cx);
  const a2 = Math.atan2(tcy - center.cy, tcx - center.cx);
  const rFrom = Math.min(from.width, from.height) / 2 + 1;
  const rTo = Math.min(to.width, to.height) / 2 + 2;

  const sx = fcx + Math.cos(a1) * rFrom;
  const sy = fcy + Math.sin(a1) * rFrom;
  const ex = tcx - Math.cos(a2) * rTo;
  const ey = tcy - Math.sin(a2) * rTo;

  const dist = Math.hypot(ex - sx, ey - sy);
  const ctrl = clamp(dist * 0.44, 24, 86);

  const c1x = sx + Math.cos(a1) * ctrl;
  const c1y = sy + Math.sin(a1) * ctrl;
  const c2x = ex - Math.cos(a2) * ctrl;
  const c2y = ey - Math.sin(a2) * ctrl;

  return {
    d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    sx,
    sy,
    ex,
    ey,
    mx: (sx + ex) / 2,
    my: (sy + ey) / 2,
  };
}

/** Bezier path between two card rects for board edges. */
export function buildConnectorPath(
  from: CardRect,
  to: CardRect,
  preferVertical = false,
): ConnectorGeometry {
  const fcx = from.x + from.width / 2;
  const fcy = from.y + from.height / 2;
  const tcx = to.x + to.width / 2;
  const tcy = to.y + to.height / 2;

  const dx = tcx - fcx;
  const dy = tcy - fcy;

  let sx: number;
  let sy: number;
  let ex: number;
  let ey: number;
  let d: string;

  if (
    preferVertical &&
    (to.y >= from.y + from.height - 12 || from.y >= to.y + to.height - 12)
  ) {
    sx = fcx;
    ex = tcx;
    if (to.y >= from.y + from.height - 12) {
      sy = from.y + from.height;
      ey = to.y;
    } else {
      sy = from.y;
      ey = to.y + to.height;
    }
    const midY = (sy + ey) / 2;
    d = `M ${sx} ${sy} C ${sx} ${midY}, ${ex} ${midY}, ${ex} ${ey}`;
  } else if (Math.abs(dx) >= Math.abs(dy) * 0.72 || Math.abs(dx) > 90) {
    if (dx >= 0) {
      sx = from.x + from.width;
      sy = fcy;
      ex = to.x;
      ey = tcy;
    } else {
      sx = from.x;
      sy = fcy;
      ex = to.x + to.width;
      ey = tcy;
    }
    const ctrl = clamp(Math.abs(ex - sx) * 0.45, 44, 180);
    const dir = dx >= 0 ? 1 : -1;
    d = `M ${sx} ${sy} C ${sx + dir * ctrl} ${sy}, ${ex - dir * ctrl} ${ey}, ${ex} ${ey}`;
  } else {
    if (dy >= 0) {
      sx = fcx;
      sy = from.y + from.height;
      ex = tcx;
      ey = to.y;
    } else {
      sx = fcx;
      sy = from.y;
      ex = tcx;
      ey = to.y + to.height;
    }
    const ctrl = clamp(Math.abs(ey - sy) * 0.45, 40, 160);
    const dir = dy >= 0 ? 1 : -1;
    d = `M ${sx} ${sy} C ${sx} ${sy + dir * ctrl}, ${ex} ${ey - dir * ctrl}, ${ex} ${ey}`;
  }

  return {
    d,
    sx,
    sy,
    ex,
    ey,
    mx: (sx + ex) / 2,
    my: (sy + ey) / 2,
  };
}
