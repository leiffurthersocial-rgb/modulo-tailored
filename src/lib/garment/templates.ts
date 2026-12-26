import type { BodyShape } from "./bodyshape";
import { ClothBuilder, type Cloth, type P2, type P3 } from "./cloth";
import type { Pin } from "./sim";

/** Complete garment measurements in cm; circumferences go all the way round. */
export interface TopSpec {
  chest: number;
  waist: number;
  hem: number;
  /** hips, only used by dresses that reach below them */
  hips?: number;
  shoulder: number;
  length: number;
  sleeve: number; // 0 = sleeveless
  upperArm: number;
  cuff: number;
  neckWidth: number;
  neckDrop: number;
  /** V instead of round */
  vNeck?: boolean;
  /** hem and cuffs gathered into ribbing */
  ribbed?: boolean;
}
export interface TrouserSpec {
  waist: number;
  hips: number;
  thigh: number;
  knee: number;
  legOpening: number;
  rise: number;
  inseam: number;
}
export interface SkirtSpec {
  waist: number;
  hips: number;
  hem: number;
  length: number;
}
export interface Draft {
  cloth: Cloth;
  pins: Pin[];
  side?: Int8Array;
  /** neckline render vertices, closed ring starting at the front centre and going to the wearer's left */
  neckline?: number[];
  /** distance below the neck point (tops) or waistband (bottoms) for zone colouring */
  marks: Record<string, number>;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const mix = (a: P3, b: P3, t: number): P3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const len2 = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Ellipse perimeter (Ramanujan). */
const ellipse = (a: number, b: number) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));

/** Half depth that gives an ellipse of half width `a` the wanted girth. */
function depthFor(girth: number, a: number, min: number): number {
  let lo = min;
  let hi = min * 2.4;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (ellipse(a, m) < girth) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** Piecewise-linear profile through [distance, value] points. */
const profile = (pts: [number, number][]) => (d: number) => {
  for (let i = 1; i < pts.length; i++) if (d <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], smooth((d - pts[i - 1][0]) / Math.max(1e-6, pts[i][0] - pts[i - 1][0])));
  return pts[pts.length - 1][1];
};

/**
 * Flared panels are cut on a curve: every column of a panel must be equally long from
 * the top edge down, or the side seams would hang lower than the centre.
 */
function curvedDrop(half: (d: number) => number, from: number, to: number) {
  const N = 160;
  const dd = (to - from) / N;
  return (u: number, d: number) => {
    if (d <= from) return d;
    let y = from;
    for (let e = from; e < d - 1e-6; e += dd) {
      const h = Math.min(dd, d - e);
      const run = (u * (half(e + h) - half(e))) / h;
      y += h * Math.sqrt(Math.max(0.2, 1 - run * run));
    }
    return y;
  };
}

/** Grid spacing on the pattern, cm. */
export const CELL = 1.5;

/* ── Tops and dresses ─────────────────────────────────────── */

const topDims = (s: TopSpec) => {
  const slope = clamp((s.shoulder - s.neckWidth) * 0.5 * 0.33, 2.5, 6);
  // armhole deep enough for the sleeve, and clear of the armpit
  const depth = clamp(s.chest / 8 + 9.5, 17, 30);
  return { slope, depth, underarm: slope + depth };
};

/** `ref` fixes the grid, so all sizes of an item share one topology. */
export function draftTop(s: TopSpec, B: BodyShape, ref: TopSpec = s, cell = CELL): Draft {
  const { L } = B;
  const { slope, depth, underarm } = topDims(s);
  const R = topDims(ref);
  const waistAt = Math.max(underarm + 6, (L.nape[1] - L.waistY) + 1.5);
  const hipAt = waistAt + (L.waistY - L.hipY);
  const pts: [number, number][] = [[underarm, s.chest / 4]];
  if (s.length > waistAt + 4) pts.push([waistAt, s.waist / 4]);
  if (s.hips && s.length > hipAt + 6) pts.push([hipAt, s.hips / 4]);
  if (s.ribbed) pts.push([s.length - 6.5, Math.max(s.chest * 0.98, s.hem) / 4]);
  pts.push([s.length, s.hem / 4]);
  const half = profile(pts);
  const drop = curvedDrop(half, underarm, s.length);

  const nc = 2 * Math.round(ref.chest / 4 / cell);
  const nl = Math.max(4, Math.round((ref.length - R.underarm) / cell));
  const nu = Math.round(R.depth / (cell * 0.92));
  const nt = nl + nu;
  const kn = clamp(Math.round((nc / 2) * (ref.neckWidth / ref.shoulder)), 3, nc / 2 - 3); // columns from centre to neck point
  const topX = (i: number) => {
    const k = i - nc / 2;
    const a = Math.abs(k);
    const x = a <= kn ? (a / kn) * (s.neckWidth / 2) : lerp(s.neckWidth / 2, s.shoulder / 2, (a - kn) / (nc / 2 - kn));
    return Math.sign(k) * x;
  };
  const backDrop = 2;
  const topY = (i: number, front: boolean) => {
    const x = Math.abs(topX(i));
    if (x >= s.neckWidth / 2 - 1e-6) return -slope * ((x - s.neckWidth / 2) / ((s.shoulder - s.neckWidth) / 2));
    const r = x / (s.neckWidth / 2);
    if (!front) return -backDrop * Math.pow(1 - r ** 4, 0.8);
    return -s.neckDrop * (s.vNeck ? 1 - r : Math.sqrt(1 - r ** 2.2));
  };
  const flat = (front: boolean) => (i: number, j: number): P2 => {
    if (j <= nl) {
      const d = lerp(s.length, underarm, j / nl);
      const u = i / nc * 2 - 1;
      return [u * half(d), -(s.hem > s.chest * 1.15 ? drop(u, d) : d)];
    }
    const t = (j - nl) / nu;
    const g = Math.pow(t, 1.12);
    const xs = s.shoulder / 2;
    const dx = s.chest / 4 - xs;
    const cutIn = front ? 1.6 : 0.8;
    const edge = xs + dx * Math.pow(1 - t, 2.4) - cutIn * Math.sin(Math.PI * Math.pow(t, 0.8));
    const u = i / nc * 2 - 1;
    const x = lerp(u, topX(i) / xs, smooth(t)) * edge;
    return [x, lerp(-underarm, topY(i, front), g)];
  };

  // Hang the pattern just above the shoulders.
  const zs = L.shoulder[2] * 0.6 + L.neckBase[2] * 0.4;
  let y0 = -Infinity;
  for (let i = 0; i <= nc; i++) {
    const x = topX(i);
    if (Math.abs(x) < s.neckWidth / 2 - 0.1) continue;
    y0 = Math.max(y0, B.topAt(clamp(x, -L.acromion[0], L.acromion[0]), zs) + 0.9 - topY(i, true));
  }
  const place = (front: boolean) => {
    const f = flat(front);
    return (i: number, j: number): P3 => {
      const [px, py] = f(i, j);
      const y = y0 + py;
      const t = clamp((j - nl) / nu, 0, 1);
      const w = half(j <= nl ? -py : underarm);
      const tr = B.trunk(Math.min(y, L.shoulder[1] - 6));
      const a = tr.a + 1.8;
      const b = depthFor(w * 4, a, tr.b + 1.6);
      const phi = Math.PI * (1 - i / nc);
      const sgn = front ? 1 : -1;
      const ex = a * Math.cos(phi);
      const ez = sgn * b * Math.pow(Math.sin(phi), 0.8);
      if (t === 0) return [ex, y, tr.zc + ez];
      const r = Math.abs(topX(i)) / (s.neckWidth / 2);
      const topZ = r < 1 ? sgn * (front ? 8.5 : 6) * Math.sqrt(1 - r * r) : 0;
      const e = smooth(t);
      return [lerp(ex, px, smooth(t * 2.5)), y, lerp(tr.zc, zs, e) + lerp(ez, topZ, Math.pow(e, 1.5))];
    };
  };

  const c = new ClothBuilder();
  const front = c.panel("front", nc, nt, flat(true), place(true), true);
  const back = c.panel("back", nc, nt, flat(false), place(false), false);
  for (let j = 0; j <= nl; j++) for (const i of [0, nc]) c.sew(front.at(i, j), back.at(i, j));
  for (let i = 0; i <= nc; i++) if (Math.abs(i - nc / 2) >= kn) c.sew(front.at(i, nt), back.at(i, nt));

  if (s.sleeve > 0) for (const side of [1, -1] as const) sleeve(side);

  function sleeve(side: 1 | -1) {
    const col = side === 1 ? nc : 0;
    // armhole ring: underarm → front → shoulder tip → back → underarm
    const ring = [
      ...Array.from({ length: nu + 1 }, (_, k) => front.at(col, nl + k)),
      ...Array.from({ length: nu }, (_, k) => back.at(col, nt - 1 - k)),
    ];
    const m = 2 * nu;
    const cum = [0];
    for (let k = 1; k <= m; k++) cum.push(cum[k - 1] + len2(c.flat(ring[k - 1]), c.flat(ring[k])));
    const total = cum[m];
    const bw = s.upperArm;
    // cap height so that the cap seam is as long as the armhole
    const capPoint = (q: number, h: number): P2 => [(bw / 2) * q, (h * (1 + Math.cos(Math.PI * q))) / 2];
    const capLength = (h: number) => { let l = 0; for (let k = 0; k < 40; k++) l += len2(capPoint(-1 + k / 20, h), capPoint(-1 + (k + 1) / 20, h)); return l; };
    let h = 1;
    while (h < Math.min(depth * 0.85, s.sleeve - 2.5) && capLength(h) < total * 1.01) h += 0.25;
    // spread ring vertices along the cap by arc length
    const dense = Array.from({ length: 401 }, (_, k) => capPoint(-1 + k / 200, h));
    const dl = [0];
    for (let k = 1; k <= 400; k++) dl.push(dl[k - 1] + len2(dense[k - 1], dense[k]));
    const cap = cum.map((l) => {
      const want = (l / total) * dl[400];
      let k = 1;
      while (k < 400 && dl[k] < want) k++;
      const t = clamp((want - dl[k - 1]) / (dl[k] - dl[k - 1] || 1), 0, 1);
      return [lerp(dense[k - 1][0], dense[k][0], t), lerp(dense[k - 1][1], dense[k][1], t)] as P2;
    });
    const rows = Math.max(4, Math.round((ref.sleeve - 6) / cell));
    const yCuff = h - s.sleeve;
    const sFlat = (k: number, r: number): P2 => {
      const t = r / rows;
      const [cx, cy] = cap[k];
      const y = lerp(cy, yCuff, t);
      const taper = smooth(clamp((0 - y) / Math.max(1, -yCuff), 0, 1) * 0.9 + 0.1 * t);
      // ribbed cuffs gather the sleeve only in the last few centimetres
      const full = lerp(1, Math.max(s.cuff, bw * 0.72) / bw, taper);
      const k2 = s.ribbed && s.sleeve > 40 ? lerp(full, s.cuff / bw, smooth((yCuff + 7.5 - y) / 2.5)) : lerp(1, s.cuff / bw, taper);
      return [cx * k2, y];
    };
    const arm = [L.shoulder, L.elbow, L.wrist].map((p) => [p[0] * side, p[1], p[2]] as P3);
    const segs = [Math.hypot(...arm[1].map((v, k) => v - arm[0][k])), Math.hypot(...arm[2].map((v, k) => v - arm[1][k]))];
    const along = (d: number): { p: P3; dir: P3 } => {
      const k = d < segs[0] ? 0 : 1;
      const dir = arm[k + 1].map((v, n) => (v - arm[k][n]) / segs[k]) as P3;
      const base = k === 0 ? d : d - segs[0];
      return { p: arm[k].map((v, n) => v + dir[n] * base) as P3, dir };
    };
    const sPlace = (k: number, r: number): P3 => {
      const hole = c.position(ring[k]);
      if (r === 0) return hole;
      const t = r / rows;
      const { p, dir } = along(1 + t * (s.sleeve - 1));
      // up/out direction square to the arm, and forward
      const out: P3 = [-dir[1] * side, dir[0] * side, 0];
      const on = Math.hypot(...out);
      const q = -1 + (2 * k) / m;
      const width = Math.abs(sFlat(m, r)[0] - sFlat(0, r)[0]);
      const rad = clamp(width / (2 * Math.PI), 4.5 - 1.5 * t, 10);
      const cs = Math.cos(Math.PI * q) * rad;
      const sn = Math.sin(Math.PI * Math.abs(q)) * rad * (q < 0 ? 1 : -1);
      const ringPos: P3 = [p[0] + (out[0] / on) * cs, p[1] + (out[1] / on) * cs, p[2] + sn];
      const moved: P3 = [hole[0] + dir[0] * t * s.sleeve * 0.7, hole[1] + dir[1] * t * s.sleeve * 0.7, hole[2]];
      return mix(moved, ringPos, smooth(t * Math.max(2, s.sleeve / 14)));
    };
    const p = c.panel(side === 1 ? "sleeveL" : "sleeveR", m, rows, sFlat, sPlace, side === -1);
    for (let k = 0; k <= m; k++) c.sew(ring[k], p.at(k, 0));
    for (let r = 0; r <= rows; r++) c.sew(p.at(0, r), p.at(m, r));
  }

  const mid = nc / 2;
  const neckline = [
    ...Array.from({ length: kn }, (_, k) => front.at(mid + k, nt)),
    ...Array.from({ length: 2 * kn }, (_, k) => back.at(mid + kn - k, nt)),
    ...Array.from({ length: kn }, (_, k) => front.at(mid - kn + k, nt)),
  ];
  return { cloth: c.build(), pins: [], neckline, marks: { underarm, waist: waistAt, hips: hipAt, length: s.length, sleeve: s.sleeve } };
}

/* ── Trousers and shorts ──────────────────────────────────── */

export function draftTrousers(spec: TrouserSpec, B: BodyShape, ref: TrouserSpec = spec, cell = CELL): Draft {
  const { L } = B;
  // Shops measure the rise along the curved crotch seam; the panel height is a little less.
  const s = { ...spec, rise: spec.rise - 2.5 };
  const nc = Math.max(8, Math.round(ref.thigh / 2 / cell));
  const nl = Math.max(3, Math.round(ref.inseam / cell));
  const nr = Math.round(ref.rise / cell);
  const nt = nl + nr;
  const kneeAt = Math.min(s.inseam * 0.5, 38);
  const ext = Math.max(2, s.thigh / 2 - s.hips / 4);
  const width = profile([[0, s.thigh / 2], [kneeAt, s.inseam > 30 ? s.knee / 2 : lerp(s.thigh, s.legOpening, 0.5) / 2], [s.inseam, s.legOpening / 2]]);
  const backRaise = 3.5;
  const crotchY = L.crotch[1] - 0.8;
  // The side seam follows the body's own curve from hip to waistband.
  const gTop = B.trunk(crotchY + s.rise).girth;
  const hipCurve = (t: number) => {
    const wide = Math.max(B.trunk(L.hipY).girth - gTop, 1);
    const body = clamp(1 - (B.trunk(Math.max(L.hipY, crotchY + s.rise * t)).girth - gTop) / wide, 0, 1);
    return lerp(smooth((t - 0.2) / 0.8), body, 0.6) * smooth(t / 0.35);
  };

  const flat = (front: boolean) => (i: number, j: number): P2 => {
    const u = i / nc; // 0 inner, 1 outer
    const e = front ? ext * 0.65 : ext * 1.35;
    const crotchW = s.hips / 4 + e;
    if (j <= nl) {
      const d = s.inseam * (1 - j / nl);
      const w = width(d) + (crotchW - s.thigh / 2) * smooth(1 - d / Math.max(12, s.inseam * 0.5));
      const mid = (s.hips / 4 - e) / 2;
      return [mid + (u - 0.5) * w, -s.rise - d];
    }
    const t = (j - nl) / nr;
    const inner = -e * Math.pow(1 - clamp(t / 0.55, 0, 1), 2.2);
    const outer = lerp(s.hips / 4, s.waist / 4, hipCurve(t));
    const top = front ? 0 : backRaise * (1 - u);
    return [lerp(inner, outer, u), lerp(-s.rise, top, t)];
  };
  const place = (front: boolean, side: 1 | -1) => (i: number, j: number): P3 => {
    const u = i / nc;
    const sg = front ? 1 : -1;
    const [, py] = flat(front)(i, j);
    // start gathered above the foot, so the hem falls over the instep like it does when dressing
    const raw = crotchY + s.rise + py;
    const y = raw < 9 ? 9 - (9 - raw) * 0.45 : raw;
    const legRing = (yy: number, girth: number): P3 => {
      const l = B.leg(yy);
      const grow = Math.max(0, (girth - ellipse(l.a, l.b)) / (2 * Math.PI));
      const [ra, rb] = [l.a + Math.min(4, Math.max(0.8, grow)), l.b + Math.max(0.8, grow)];
      const phi = Math.PI * (1 - u);
      const cx = Math.max(l.x, ra + 0.5);
      return [cx + ra * Math.cos(phi), yy, l.z + sg * rb * Math.sin(phi)];
    };
    let p: P3;
    if (j <= nl) p = legRing(y, 2 * (flat(front)(nc, j)[0] - flat(front)(0, j)[0]));
    else {
      const t = (j - nl) / nr;
      const tr = B.trunk(y);
      const a = tr.a + 1.2;
      const b = depthFor(4 * lerp(s.hips / 4, s.waist / 4, t), a, tr.b + 1.2);
      const phi = (Math.PI / 2) * (1 - u);
      const hip: P3 = [a * Math.cos(phi) + 0.0, y, tr.zc + sg * b * Math.sin(phi)];
      p = mix(legRing(y, s.thigh), hip, smooth(t * 2.6));
      if (i === 0) p[0] = 0;
    }
    return [p[0] * side, p[1], p[2]];
  };

  const c = new ClothBuilder();
  const mk = (front: boolean, side: 1 | -1) => {
    const f = flat(front);
    return c.panel(`${front ? "front" : "back"}${side === 1 ? "L" : "R"}`, nc, nt, (i, j) => { const [x, y] = f(i, j); return [x * side, y]; }, place(front, side), front === (side === 1));
  };
  const [fl, bl, fr, br] = [mk(true, 1), mk(false, 1), mk(true, -1), mk(false, -1)];
  for (const [f, b] of [[fl, bl], [fr, br]]) {
    for (let j = 0; j <= nt; j++) c.sew(f.at(nc, j), b.at(nc, j));
    for (let j = 0; j <= nl; j++) c.sew(f.at(0, j), b.at(0, j));
  }
  for (let j = nl; j <= nt; j++) { c.sew(fl.at(0, j), fr.at(0, j)); c.sew(bl.at(0, j), br.at(0, j)); }
  const cloth = c.build();
  const side = new Int8Array(cloth.nParticles);
  for (const [p, sg] of [[fl, 1], [bl, 1], [fr, -1], [br, -1]] as const)
    for (let j = 0; j < nl; j++) for (let i = 0; i <= nc; i++) side[cloth.particle[p.at(i, j)]] = sg;
  const waistY = crotchY + s.rise;
  const pins: Pin[] = [];
  for (const [p, isFront] of [[fl, true], [fr, true], [bl, false], [br, false]] as const)
    for (let i = 0; i <= nc; i++) pins.push({ particle: cloth.particle[p.at(i, nt)], y: waistY + (isFront ? 0 : backRaise * 0.6 * (1 - i / nc)), strength: 0.5 });
  return { cloth, pins, side, marks: { crotch: s.rise, inseam: s.inseam, length: s.rise + s.inseam } };
}

/* ── Skirts ───────────────────────────────────────────────── */

export function draftSkirt(s: SkirtSpec, B: BodyShape, ref: SkirtSpec = s, cell = CELL): Draft {
  const { L } = B;
  const waistY = clamp(B.heightForGirth(s.waist - 0.5), L.hipY + 8, L.waistY + 1);
  const hipAt = clamp(waistY - L.hipY, 8, s.length * 0.7);
  const half = profile([[0, s.waist / 4], [hipAt, s.hips / 4], [s.length, s.hem / 4]]);
  const drop = curvedDrop(half, 0, s.length);
  const nc = 2 * Math.round(Math.max(ref.hips, ref.hem * 0.75) / 4 / cell);
  const nt = Math.round(ref.length / cell);
  const flat = (i: number, j: number): P2 => { const d = s.length * (1 - j / nt); const u = i / nc * 2 - 1; return [u * half(d), -drop(u, d)]; };
  const place = (front: boolean) => (i: number, j: number): P3 => {
    const d = s.length * (1 - j / nt);
    const y = Math.max(1, waistY - d);
    const tr = B.trunk(y);
    // same outline as the body, scaled up to the cloth's girth
    const k = Math.max(1.06, (half(d) * 4) / tr.girth);
    const [a, b] = [tr.a * k, tr.b * k];
    const phi = Math.PI * (1 - i / nc);
    return [a * Math.cos(phi), y, tr.zc + (front ? 1 : -1) * b * Math.sin(phi)];
  };
  const c = new ClothBuilder();
  const f = c.panel("front", nc, nt, flat, place(true), true);
  const b = c.panel("back", nc, nt, flat, place(false), false);
  for (let j = 0; j <= nt; j++) for (const i of [0, nc]) c.sew(f.at(i, j), b.at(i, j));
  const cloth = c.build();
  const pins: Pin[] = [f, b].flatMap((p) => Array.from({ length: nc + 1 }, (_, i) => ({ particle: cloth.particle[p.at(i, nt)], y: waistY, strength: 0.5 })));
  return { cloth, pins, marks: { hips: hipAt, length: s.length } };
}
