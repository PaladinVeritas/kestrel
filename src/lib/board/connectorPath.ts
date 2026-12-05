export interface CardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

/**
 * Ports and lane for a vertical connector: x offsets from each card's centre,
 * and the y of the horizontal run, so sibling edges don't share a segment.
 */
export interface ConnectorRoute {
  startOffset: number;
  endOffset: number;
  laneY?: number;
}

/**
 * Spreads downward edges over each card's bottom and top edge (ordered by the
 * other end's x, so fans don't cross at the card) and gives every parent its
 * own horizontal lane above the target row, so threads never merge into one bus.
 */
export function computeConnectorRoutes(
  edges: ReadonlyArray<{ id: string; fromId: string; toId: string }>,
  rects: Map<string, CardRect>,
): Map<string, ConnectorRoute> {
  type Item = { id: string; fromId: string; toId: string; from: CardRect; to: CardRect };
  const cx = (r: CardRect) => r.x + r.width / 2;
  const items: Item[] = [];
  for (const e of edges) {
    const from = rects.get(e.fromId);
    const to = rects.get(e.toId);
    if (!from || !to || to.y < from.y + from.height - 12) continue;
    items.push({ ...e, from, to });
  }

  const groupBy = (key: (it: Item) => string) => {
    const map = new Map<string, Item[]>();
    for (const it of items) {
      const k = key(it);
      const list = map.get(k);
      if (list) list.push(it);
      else map.set(k, [it]);
    }
    return map.values();
  };
  const spread = (i: number, n: number, span: number) =>
    n > 1 ? -span / 2 + (span * i) / (n - 1) : 0;

  const routes = new Map<string, ConnectorRoute>();
  for (const it of items) routes.set(it.id, { startOffset: 0, endOffset: 0 });

  for (const group of groupBy((it) => it.fromId)) {
    group.sort((a, b) => cx(a.to) - cx(b.to));
    group.forEach((it, i) => {
      routes.get(it.id)!.startOffset = spread(i, group.length, it.from.width * 0.6);
    });
  }
  for (const group of groupBy((it) => it.toId)) {
    group.sort((a, b) => cx(a.from) - cx(b.from));
    group.forEach((it, i) => {
      routes.get(it.id)!.endOffset = spread(i, group.length, it.to.width * 0.5);
    });
  }
  // One band per target row; parents in it get evenly spaced lanes.
  for (const band of groupBy((it) => String(Math.round(it.to.y)))) {
    const parents = Array.from(new Set(band.map((it) => it.fromId)));
    const parentX = new Map(band.map((it) => [it.fromId, cx(it.from)]));
    parents.sort((a, b) => parentX.get(a)! - parentX.get(b)!);
    const n = parents.length;
    const step = n > 1 ? Math.min(7, 36 / (n - 1)) : 0;
    for (const it of band) {
      const fromBottom = it.from.y + it.from.height;
      const base = it.to.y - Math.min((it.to.y - fromBottom) / 2, 24);
      routes.get(it.id)!.laneY = base + (parents.indexOf(it.fromId) - (n - 1) / 2) * step;
    }
  }
  return routes;
}

/**
 * Thread spine: out of the head's left side, down a gutter left of the column,
 * into the record's left side. Siblings share the gutter, so a column reads as
 * one bracket instead of lines running through the cards stacked above.
 */
export function buildSpinePath(
  from: CardRect,
  to: CardRect,
): { d: string; sx: number; sy: number; ex: number; ey: number; mx: number; my: number } {
  const gx = Math.min(from.x, to.x) - 14;
  const sy = from.y + from.height / 2;
  const ey = to.y + to.height / 2;
  const dir = ey >= sy ? 1 : -1;
  const r = Math.min(6, Math.abs(ey - sy) / 2);
  const d =
    `M ${from.x} ${sy} H ${gx + r} Q ${gx} ${sy}, ${gx} ${sy + dir * r} ` +
    `V ${ey - dir * r} Q ${gx} ${ey}, ${gx + r} ${ey} H ${to.x}`;
  return { d, sx: from.x, sy, ex: to.x, ey, mx: gx, my: ey };
}

/** Bezier path between two card rects for board edges. */
export function buildConnectorPath(
  from: CardRect,
  to: CardRect,
  preferVertical = false,
  elbow = false,
  route?: ConnectorRoute,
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
    sx = fcx + (route?.startOffset ?? 0);
    ex = tcx + (route?.endOffset ?? 0);
    if (to.y >= from.y + from.height - 12) {
      sy = from.y + from.height;
      ey = to.y;
    } else {
      sy = from.y;
      ey = to.y + to.height;
    }
    const lo = Math.min(sy, ey) + 6;
    const hi = Math.max(sy, ey) - 6;
    const midY =
      route?.laneY !== undefined && lo < hi
        ? clamp(route.laneY, lo, hi)
        : (sy + ey) / 2;
    if (elbow && Math.abs(ex - sx) < 16) {
      d = `M ${sx} ${sy} V ${ey}`;
    } else if (elbow) {
      // Orthogonal tree trunk: down, across, down, with rounded corners.
      const vDir = ey >= sy ? 1 : -1;
      const hDir = ex >= sx ? 1 : -1;
      const r = Math.min(8, Math.abs(ex - sx) / 2, Math.abs(midY - sy));
      d =
        `M ${sx} ${sy} V ${midY - vDir * r} ` +
        `Q ${sx} ${midY}, ${sx + hDir * r} ${midY} ` +
        `H ${ex - hDir * r} ` +
        `Q ${ex} ${midY}, ${ex} ${midY + vDir * r} ` +
        `V ${ey}`;
    } else {
      d = `M ${sx} ${sy} C ${sx} ${midY}, ${ex} ${midY}, ${ex} ${ey}`;
    }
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
