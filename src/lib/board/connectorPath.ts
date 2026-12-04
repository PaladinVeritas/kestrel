export interface CardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

/** Bezier path between two card rects for board edges. */
export function buildConnectorPath(
  from: CardRect,
  to: CardRect,
  preferVertical = false,
): {
  d: string;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  mx: number;
  my: number;
} {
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
    if (to.y >= from.y + from.height - 12) {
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
