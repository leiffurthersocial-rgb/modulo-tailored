import type { Avatar } from "../body/avatar";
import type { Landmarks } from "../body/measure";
import { convexHull, perimeter, slice, type Loop } from "../body/slice";
import { buildSdf, sampleSdf, type Sdf } from "./sdf";

/** Everything the garment templates need to know about the body they dress. */
export interface BodyShape {
  L: Landmarks;
  sdf: Sdf;
  /** trunk (or both legs) outline at height y: half width, half depth, depth centre, tape length */
  trunk(y: number): { a: number; b: number; zc: number; girth: number };
  /** left leg or foot outline at height y: centre and half extents */
  leg(y: number): { x: number; z: number; a: number; b: number };
  /** height of the shoulder surface above (x, z) */
  topAt(x: number, z: number): number;
  /** highest y below the chest where the trunk is at least `girth` round, searching from the waist down */
  heightForGirth(girth: number): number;
}

export function bodyShape(av: Avatar): BodyShape {
  const L = av.landmarks;
  const pos = av.positions;
  const quads = av.model.faces.body;
  const sdf = buildSdf(av.mesh.positions, av.mesh.triangles);
  const cacheT = new Map<number, ReturnType<BodyShape["trunk"]>>();
  const loops = (y: number) => slice(pos, quads, [0, y, 0], [0, 1, 0]);
  // planeAxes for a horizontal plane gives u = ±x, v = ±z; recover signs from a known point set
  const extent = (ls: Loop[]) => {
    const hull = convexHull(ls.flatMap((l) => l.points));
    const xs = hull.map((p) => p[0]);
    const zs = hull.map((p) => p[1]);
    return { a: (Math.max(...xs) - Math.min(...xs)) / 2, b: (Math.max(...zs) - Math.min(...zs)) / 2, zc: (Math.max(...zs) + Math.min(...zs)) / 2, girth: perimeter(hull) };
  };
  const zSign = (() => {
    // the feet point forward (+z), so the ankle-to-toe slice tells which way v runs
    const l = loops(3).filter((q) => Math.abs(q.cx) > 1);
    const v = l.reduce((s, q) => s + q.cy, 0) / l.length;
    return Math.sign(v) || 1;
  })();

  const trunk = (yRaw: number) => {
    const y = Math.round(yRaw * 2) / 2;
    if (!cacheT.has(y)) {
      const all = loops(Math.min(Math.max(y, 2), L.shoulder[1]));
      let use: Loop[];
      if (y >= L.crotch[1]) {
        const mid = all.filter((l) => Math.abs(l.cx) < 6);
        use = mid.length ? mid : all;
      } else {
        const c = leg(y);
        use = all.filter((l) => Math.abs(Math.abs(l.cx) - c.x) < 7);
      }
      const e = extent(use);
      cacheT.set(y, { ...e, zc: e.zc * zSign });
    }
    return cacheT.get(y)!;
  };
  const path = [L.hip, L.knee, L.ankle];
  const cacheL = new Map<number, ReturnType<BodyShape["leg"]>>();
  function leg(yRaw: number) {
    const y = Math.round(yRaw * 2) / 2;
    if (!cacheL.has(y)) cacheL.set(y, legAt(y));
    return cacheL.get(y)!;
  }
  function legAt(y: number) {
    const k = y > L.knee[1] ? 0 : 1;
    const [p, q] = [path[k], path[k + 1]];
    const t = (p[1] - y) / (p[1] - q[1]);
    const x = p[0] + (q[0] - p[0]) * t;
    const z = p[2] + (q[2] - p[2]) * t;
    const ls = loops(Math.max(2, y)).filter((l) => l.cx > 1 || l.cx < -1);
    const near = ls.sort((m, n) => Math.abs(Math.abs(m.cx) - x) - Math.abs(Math.abs(n.cx) - x))[0];
    if (!near) return { x, z, a: 8, b: 8 };
    const e = extent([near]);
    const xs = near.points.map((q) => Math.abs(q[0]));
    return { x: (Math.max(...xs) + Math.min(...xs)) / 2, z: e.zc * zSign, a: e.a, b: e.b };
  }
  const o = new Float64Array(4);
  const topAt = (x: number, z: number) => {
    for (let y = L.neckBase[1] + 14; y > L.waistY; y -= 0.25) {
      sampleSdf(sdf, x, y, z, o);
      if (o[0] < 0.1) return y;
    }
    return L.shoulder[1];
  };
  const heightForGirth = (girth: number) => {
    for (let y = L.waistY + 4; y > L.crotch[1] + 6; y -= 0.5) if (trunk(y).girth >= girth) return y;
    return L.hipY + 4;
  };
  return { L, sdf, trunk, leg, topAt, heightForGirth };
}
