/** Cross-sections of a triangle/quad mesh, and tape-measure perimeters on them. */
export type Vec3 = [number, number, number];

export interface Loop {
  /** 2D points in the slicing plane (unordered segments flattened: a0,b0,a1,b1…) */
  points: [number, number][];
  cx: number;
  cy: number;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const normalize = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** In-plane axes. For a horizontal plane u = +x and v = +z. */
export function planeAxes(n: Vec3): [Vec3, Vec3] {
  const ref: Vec3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
  const u = normalize(cross(n, ref));
  return [u, cross(u, n)];
}

/** Slices quads with a plane and returns the connected outlines. */
export function slice(pos: ArrayLike<number>, quads: ArrayLike<number>, origin: Vec3, normal: Vec3): Loop[] {
  const n = normalize(normal);
  const [u, v] = planeAxes(n);
  const d0 = dot(origin, n);
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    let r = x;
    while (parent.get(r)! !== r) r = parent.get(r)!;
    while (parent.get(x)! !== r) { const nx = parent.get(x)!; parent.set(x, r); x = nx; }
    return r;
  };
  const point = new Map<number, [number, number]>();
  const side = (i: number) => pos[i * 3] * n[0] + pos[i * 3 + 1] * n[1] + pos[i * 3 + 2] * n[2] - d0;
  const crossEdge = (a: number, b: number, da: number, db: number) => {
    const key = a < b ? a * 65536 + b : b * 65536 + a;
    if (!point.has(key)) {
      const t = da / (da - db);
      const p: Vec3 = [0, 1, 2].map((k) => pos[a * 3 + k] + t * (pos[b * 3 + k] - pos[a * 3 + k]) - origin[k]) as Vec3;
      point.set(key, [dot(p, u), dot(p, v)]);
      parent.set(key, key);
    }
    return key;
  };
  for (let f = 0; f < quads.length; f += 4) {
    const s = [0, 1, 2, 3].map((k) => side(quads[f + k]));
    if ((s[0] > 0 && s[1] > 0 && s[2] > 0 && s[3] > 0) || (s[0] <= 0 && s[1] <= 0 && s[2] <= 0 && s[3] <= 0)) continue;
    let first = -1;
    for (let k = 0; k < 4; k++) {
      const m = (k + 1) & 3;
      if (s[k] > 0 === s[m] > 0) continue;
      const key = crossEdge(quads[f + k], quads[f + m], s[k], s[m]);
      if (first < 0) first = key;
      else parent.set(find(key), find(first));
    }
  }
  const loops = new Map<number, [number, number][]>();
  for (const [key, p] of point) {
    const r = find(key);
    if (!loops.has(r)) loops.set(r, []);
    loops.get(r)!.push(p);
  }
  return [...loops.values()].map((points) => ({
    points,
    cx: points.reduce((a, p) => a + p[0], 0) / points.length,
    cy: points.reduce((a, p) => a + p[1], 0) / points.length,
  }));
}

export function convexHull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (pts: [number, number][]) => {
    const h: [number, number][] = [];
    for (const q of pts) {
      while (h.length >= 2 && turn(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
}

export function perimeter(poly: [number, number][]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return s;
}

/** What a tape measure pulled tight around the outline would read. */
export const tape = (loop: Loop | undefined) => (loop ? perimeter(convexHull(loop.points)) : NaN);
