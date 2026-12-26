import type { Cloth } from "./cloth";
import { sampleSdf, type Sdf } from "./sdf";

/** How a cloth behaves in the solver. 0–1 stiffness per substep. */
export interface Drape {
  /** resistance to being stretched */
  stretch: number;
  /** resistance to being pushed together */
  compress: number;
  /** resistance to folding */
  bend: number;
  /** gap between skin and cloth, cm */
  thickness: number;
  friction: number;
}
/** Holds a particle's height, e.g. a waistband. */
export interface Pin { particle: number; y: number; strength: number }

export interface SimOptions {
  drape: Drape;
  pins?: Pin[];
  /** particles that must stay on one side of the centre plane (+1 left leg, -1 right leg) */
  side?: Int8Array;
  frames?: number;
  substeps?: number;
}

/** Edge list with rest lengths from the flat pattern, plus fold springs across every inner edge. */
function constraints(c: Cloth) {
  const edges = new Map<number, { a: number; b: number; rest: number; n: number; opp: { v: number; la: number; lb: number }[] }>();
  const len = (u: number, v: number) => Math.hypot(c.uv[u * 2] - c.uv[v * 2], c.uv[u * 2 + 1] - c.uv[v * 2 + 1]);
  for (let t = 0; t < c.tris.length; t += 3) {
    const r = [c.tris[t], c.tris[t + 1], c.tris[t + 2]];
    for (let k = 0; k < 3; k++) {
      const [u, v, w] = [r[k], r[(k + 1) % 3], r[(k + 2) % 3]];
      let [a, b] = [c.particle[u], c.particle[v]];
      if (a === b) continue;
      let [la, lb] = [len(u, w), len(v, w)];
      if (a > b) { [a, b] = [b, a]; [la, lb] = [lb, la]; }
      const key = a * 65536 + b;
      const e = edges.get(key) ?? { a, b, rest: 0, n: 0, opp: [] };
      e.rest += len(u, v);
      e.n++;
      e.opp.push({ v: c.particle[w], la, lb });
      edges.set(key, e);
    }
  }
  const list = [...edges.values()].map((e) => ({ ...e, rest: e.rest / e.n }));
  // deterministic shuffle: avoids a directional bias in the relaxation
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const bends: { a: number; b: number; rest: number }[] = [];
  for (const e of list) {
    if (e.opp.length !== 2 || e.opp[0].v === e.opp[1].v) continue;
    // distance between the two far corners when both triangles lie flat
    const h = e.opp.map((o) => {
      const x = (o.la * o.la - o.lb * o.lb + e.rest * e.rest) / (2 * e.rest);
      return { x, y: Math.sqrt(Math.max(0, o.la * o.la - x * x)) };
    });
    bends.push({ a: e.opp[0].v, b: e.opp[1].v, rest: Math.hypot(h[0].x - h[1].x, h[0].y + h[1].y) });
  }
  const flat = (l: { a: number; b: number; rest: number }[]) => ({ a: Uint16Array.from(l, (e) => e.a), b: Uint16Array.from(l, (e) => e.b), rest: Float32Array.from(l, (e) => e.rest) });
  return { edges: flat(list), bends: flat(bends) };
}

/** Position-based cloth with many small steps. Returns settled particle positions. */
export function drapeCloth(c: Cloth, sdf: Sdf, o: SimOptions): Float32Array {
  const { drape: d } = o;
  const frames = o.frames ?? 90;
  const substeps = o.substeps ?? 8;
  const n = c.nParticles;
  const x = Float64Array.from(c.init);
  const prev = x.slice();
  const vel = new Float64Array(n * 3);
  const { edges, bends } = constraints(c);
  const out = new Float64Array(4);
  const h = 1 / 60 / substeps;

  const collide = (friction: number) => {
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      const s = o.side?.[i] ?? 0;
      if (s && x[k] * s < 0.35) x[k] = 0.35 * s;
      if (x[k + 1] < 0.3) { x[k + 1] = 0.3; x[k] += (prev[k] - x[k]) * 0.6; x[k + 2] += (prev[k + 2] - x[k + 2]) * 0.6; }
      sampleSdf(sdf, x[k], x[k + 1], x[k + 2], out);
      const pen = d.thickness - out[0];
      if (pen <= 0) continue;
      const g = Math.sqrt(out[1] ** 2 + out[2] ** 2 + out[3] ** 2);
      if (g < 1e-6) continue;
      const [nx, ny, nz] = [out[1] / g, out[2] / g, out[3] / g];
      x[k] += nx * pen; x[k + 1] += ny * pen; x[k + 2] += nz * pen;
      if (friction > 0) {
        const [mx, my, mz] = [x[k] - prev[k], x[k + 1] - prev[k + 1], x[k + 2] - prev[k + 2]];
        const mn = mx * nx + my * ny + mz * nz;
        const [tx, ty, tz] = [mx - mn * nx, my - mn * ny, mz - mn * nz];
        const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
        const f = tl < 1e-9 ? 0 : Math.min(1, (friction * pen) / tl);
        x[k] -= tx * f; x[k + 1] -= ty * f; x[k + 2] -= tz * f;
      }
    }
  };
  const relax = (e: typeof edges, kStretch: number, kCompress: number) => {
    const { a, b, rest } = e;
    for (let i = 0, m = a.length; i < m; i++) {
      const p = a[i] * 3;
      const q = b[i] * 3;
      const dx = x[q] - x[p], dy = x[q + 1] - x[p + 1], dz = x[q + 2] - x[p + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      const diff = l - rest[i];
      const s = (0.5 * (diff > 0 ? kStretch : kCompress) * diff) / l;
      x[p] += dx * s; x[p + 1] += dy * s; x[p + 2] += dz * s;
      x[q] -= dx * s; x[q + 1] -= dy * s; x[q + 2] -= dz * s;
    }
  };

  // Settle the hand-placed panels first, without gravity or momentum.
  for (let i = 0; i < 40; i++) { relax(edges, 0.5, 0.25); relax(bends, 0.1, 0.1); collide(0); }

  for (let f = 0; f < frames; f++) {
    // ramp gravity in, and take energy out towards the end so the result is at rest
    const g = -981 * Math.min(1, (f + 1) / 12);
    const damp = Math.pow(f < frames * 0.6 ? 0.985 : 0.95, 8 / substeps);
    for (let s = 0; s < substeps; s++) {
      prev.set(x);
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        vel[k] *= damp; vel[k + 1] = vel[k + 1] * damp + g * h; vel[k + 2] *= damp;
        x[k] += vel[k] * h; x[k + 1] += vel[k + 1] * h; x[k + 2] += vel[k + 2] * h;
      }
      relax(bends, d.bend * 0.3, d.bend);
      relax(edges, d.stretch, d.compress);
      if (o.pins) for (const p of o.pins) x[p.particle * 3 + 1] += (p.y - x[p.particle * 3 + 1]) * p.strength;
      collide(d.friction);
      const lim = 200;
      for (let k = 0; k < n * 3; k++) vel[k] = Math.max(-lim, Math.min(lim, (x[k] - prev[k]) / h));
    }
  }
  relax(edges, 0.3, 0.1);
  collide(0);
  collide(0);
  return Float32Array.from(x);
}
