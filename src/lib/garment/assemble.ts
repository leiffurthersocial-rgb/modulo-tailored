import type { Item } from "../data/schema";
import type { ZoneId } from "../fit/engine";
import { ZONES } from "../fit/zones";
import { isRibbed, kindOf, resolveSize, sleevesOf, type ResolvedSize } from "../fit/garment";
import { quantize, type PackArray } from "../pack";
import type { BodyShape } from "./bodyshape";
import { drapeFor } from "./fabrics";
import { sampleSdf } from "./sdf";
import { drapeCloth } from "./sim";
import { draftSkirt, draftTop, draftTrousers, type Draft, type SkirtSpec, type TopSpec, type TrouserSpec } from "./templates";


export interface PanelMeta {
  name: string;
  cols: number;
  rows: number;
  start: number;
  /** offset from pattern cm to atlas cm */
  ox: number;
  oy: number;
}
export interface GarmentMeta {
  sizes: string[];
  panels: PanelMeta[];
  atlas: { w: number; h: number };
  /** height in the atlas where the collar or hood strip starts */
  trimY: number;
  marks: Record<string, number>;
  bounds: { bottom: number; top: number };
  /** panel outlines per size, cm; drawn as a graded pattern nest */
  nest: { panel: string; outlines: [number, number][][] }[];
}

interface Topology {
  particle: number[];
  index: number[];
  lips: { of: number; inward: number[] }[];
  /** render vertex each lip vertex copies its texture position from */
  uvSrc: number[];
}

type Neckline = NonNullable<Item["details"]["neckline"]>;
const DEFAULT_NECK: Partial<Record<Item["category"], Neckline>> = { shirt: "collar", hoodie: "hood", jacket: "stand", coat: "collar", dress: "scoop" };
export const necklineOf = (item: Item): Neckline => item.details.neckline ?? DEFAULT_NECK[item.category] ?? "crew";
export const closureOf = (item: Item) =>
  item.details.closure ?? (item.category === "shirt" || item.category === "coat" ? "buttons" : item.category === "jacket" ? "zip" : "none");

/** Width where the neck turns into the shoulders. A collar seam narrower than this would climb the neck. */
function neckBaseWidth(B: BodyShape): number {
  const z = B.L.shoulder[2] * 0.6 + B.L.neckBase[2] * 0.4;
  let x = B.L.acromion[0] * 0.75;
  while (x > 4 && B.topAt(x - 0.5, z) - B.topAt(x, z) < 0.55) x -= 0.5;
  return 2 * x;
}

function draft(item: Item, r: ResolvedSize, B: BodyShape, ref: ResolvedSize): Draft {
  const spec = (z: ResolvedSize) => {
    const g = z.measures;
    const kind = kindOf(item.category);
    if (kind === "bottom") return { waist: g.waist!, hips: g.hips!, thigh: g.thigh!, knee: g.knee!, legOpening: g.legOpening!, rise: g.rise!, inseam: g.inseam! } satisfies TrouserSpec;
    if (kind === "skirt") return { waist: g.waist!, hips: g.hips!, hem: g.hem!, length: g.length! } satisfies SkirtSpec;
    const n = necklineOf(item);
    const wide = (g.shoulder! - 44) * 0.08;
    const [nw, nd] = n === "scoop" ? [22, 13] : n === "v" ? [17, 17] : n === "crew" ? [16.5 + wide, 8] : [Math.max(neckBaseWidth(B), (g.neck ?? 40) * 0.415), 7.5];
    return {
      chest: g.chest!, waist: g.waist!, hem: g.hem!, hips: g.hips, shoulder: g.shoulder!, length: g.length!, sleeve: sleevesOf(item) === "none" ? 0 : g.sleeve!,
      upperArm: g.upperArm!, cuff: g.cuff!, neckWidth: nw, neckDrop: nd, vNeck: n === "v",
      ribbed: isRibbed(item),
    } satisfies TopSpec;
  };
  const kind = kindOf(item.category);
  if (kind === "bottom") return draftTrousers(spec(r) as TrouserSpec, B, spec(ref) as TrouserSpec);
  if (kind === "skirt") return draftSkirt(spec(r) as SkirtSpec, B, spec(ref) as SkirtSpec);
  return draftTop(spec(r) as TopSpec, B, spec(ref) as TopSpec);
}

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

function normals(pos: ArrayLike<number>, tris: ArrayLike<number>, n: number): Float32Array {
  const out = new Float32Array(n * 3);
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3];
    const [ux, uy, uz, vx, vy, vz] = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2], pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const N = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) out[v + k] += N[k];
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) out[i * 3 + k] /= l;
  }
  return out;
}

/** Rows of a collar, stand or hood lofted from the settled neckline. Each row holds ring.length points. */
function loftNeck(style: "collar" | "stand" | "hood", ring: number[][], B: BodyShape, gap: number): number[][][] {
  const n = ring.length;
  const cx = ring.reduce((s, p) => s + p[0], 0) / n;
  const cz = ring.reduce((s, p) => s + p[2], 0) / n;
  const rows: number[][][] = [ring];
  const o = new Float64Array(4);
  const pushOut = (p: number[], d: number) => {
    for (let k = 0; k < 4; k++) {
      sampleSdf(B.sdf, p[0], p[1], p[2], o);
      if (o[0] >= d) break;
      const g = Math.hypot(o[1], o[2], o[3]) || 1;
      for (let c = 0; c < 3; c++) p[c] += (o[c + 1] / g) * (d - o[0]);
    }
    return p;
  };
  // profile steps: [along outward, up, extra clearance]
  const steps = style === "stand" ? 5 : style === "collar" ? 8 : 10;
  for (let r = 1; r <= steps; r++) {
    rows.push(ring.map((p, k) => {
      const [dx, dz] = [p[0] - cx, p[2] - cz];
      const l = Math.hypot(dx, dz) || 1;
      const out = [dx / l, dz / l];
      const back = Math.max(0, -out[1]); // 1 at centre back
      const front = Math.max(0, out[1]);
      const fromCentre = Math.min(k, n - k) / n; // 0 at front centre
      let q: number[];
      if (style === "stand") {
        const t = r / steps;
        q = [p[0] + out[0] * 0.5 * t, p[1] + 5 * t, p[2] + out[1] * 0.7 * t];
        return pushOut(q, gap + 0.2);
      }
      const standH = style === "collar" ? 3.2 : 3;
      const fall = style === "collar" ? 4.3 + 3 * Math.exp(-((fromCentre / 0.05) ** 2)) : 6 + 17 * smooth(back * 1.15);
      const standRows = style === "collar" ? 3 : 2;
      if (r <= standRows) {
        const t = r / standRows;
        q = [p[0] - out[0] * 0.25 * t, p[1] + standH * t * (1 - 0.25 * front), p[2] - out[1] * 0.25 * t];
        return pushOut(q, gap + 0.15);
      }
      const t = (r - standRows) / (steps - standRows);
      const puff = style === "collar" ? 1 + 0.9 * t : 1.6 + (2 + 3.2 * back) * Math.sin(Math.PI * Math.min(1, t * 0.95));
      const spread = style === "collar" ? Math.exp(-((fromCentre / 0.07) ** 2)) * (0.5 + t * 2.6) : Math.exp(-((fromCentre / 0.06) ** 2)) * 1.6;
      const sideways = k === 0 || k === n - 1 ? 0 : k < n / 2 ? 1 : -1;
      q = [p[0] + out[0] * puff + sideways * spread, p[1] + standH * (1 - 0.25 * front) + 0.25 - fall * t, p[2] + out[1] * puff];
      return pushOut(q, gap + (style === "collar" ? 0.55 : 0.6 + 2.2 * Math.sin(Math.PI * t) * (0.4 + back)));
    }));
  }
  return rows;
}

/** Drapes every size of an item and packs it for the viewer. */
export function assembleGarment(item: Item, B: BodyShape): { arrays: Record<string, PackArray>; meta: GarmentMeta } {
  const sizes = item.sizeChart.sizes.map((s) => resolveSize(item, s));
  const ref = sizes[Math.floor((sizes.length - 1) / 2)];
  const drape = drapeFor(item.fabric.kind, item.category);
  const necks = necklineOf(item);
  const isTop = kindOf(item.category) === "top" || kindOf(item.category) === "dress";
  const trim = isTop && (necks === "collar" || necks === "stand" || necks === "hood") ? necks : null;

  const arrays: Record<string, PackArray> = {};
  const shared: { topo?: Topology } = {};
  let cmRef: number[] = [];
  const bounds = { bottom: Infinity, top: -Infinity };
  const drafts = sizes.map((s) => draft(item, s, B, ref));
  const refDraft = drafts[sizes.indexOf(ref)];

  sizes.forEach((_, si) => {
    const d = drafts[si];
    const c = d.cloth;
    if (c.nParticles !== refDraft.cloth.nParticles) throw new Error(`${item.slug}: size meshes differ`);
    const settled = drapeCloth(c, B.sdf, { drape, pins: d.pins, side: d.side });
    if (settled.some((v) => !Number.isFinite(v))) throw new Error(`${item.slug} ${sizes[si].label}: draping failed`);
    const pos: number[] = Array.from(settled);
    const particle = Array.from(c.particle);
    const uvCm: number[] = Array.from(c.uv);
    const index = Array.from(c.tris);

    if (trim && d.neckline) {
      const ring = d.neckline.map((v) => { const p = c.particle[v] * 3; return [pos[p], pos[p + 1], pos[p + 2]]; });
      const rows = loftNeck(trim, ring, B, drape.thickness);
      const n = ring.length;
      const arc = [0];
      for (let k = 1; k <= n; k++) arc.push(arc[k - 1] + Math.hypot(...ring[k % n].map((v, a) => v - ring[k - 1][a])));
      const v0 = particle.length;
      // ring is closed: repeat the first column so the texture does not wrap backwards
      rows.forEach((row, r) => {
        const p0 = pos.length / 3;
        if (r > 0) row.forEach((p) => pos.push(...p));
        for (let k = 0; k <= n; k++) {
          particle.push(r === 0 ? c.particle[d.neckline![k % n]] : p0 + (k % n));
          uvCm.push(arc[k], r * 1.5);
        }
      });
      const trimRows = rows.length - 1;
      const at = (k: number, r: number) => v0 + k + r * (n + 1);
      const open = trim !== "stand"; // the turned-down part has a gap at the front
      const standRows = trim === "collar" ? 3 : 2;
      for (let r = 0; r < trimRows; r++) for (let k = 0; k < n; k++) {
        if (open && r >= standRows && (k === 0 || k === n - 1)) continue;
        // ring runs front → wearer's left (+x) → back, seen from above: counter-clockwise
        index.push(at(k, r), at(k + 1, r), at(k + 1, r + 1), at(k, r), at(k + 1, r + 1), at(k, r + 1));
      }
    }

    if (!shared.topo) {
      // Open edges get a folded-in lip so the cloth reads as having thickness.
      const count = new Map<string, { a: number; b: number; w: number; n: number }>();
      for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
        const [a, b, w] = [index[t + k], index[t + ((k + 1) % 3)], index[t + ((k + 2) % 3)]];
        const [pa, pb] = [particle[a], particle[b]];
        if (pa === pb) continue;
        const key = pa < pb ? `${pa}_${pb}` : `${pb}_${pa}`;
        const e = count.get(key);
        if (e) e.n++;
        else count.set(key, { a, b, w, n: 1 });
      }
      const lipOf = new Map<number, number>();
      const lips: { of: number; inward: number[] }[] = [];
      const lipIndex: number[] = [];
      const base = pos.length / 3;
      const extraParticle: number[] = [];
      const lipVert = (v: number, w: number) => {
        const p = particle[v];
        if (!lipOf.has(p)) { lipOf.set(p, lips.length); lips.push({ of: p, inward: [] }); }
        const l = lipOf.get(p)!;
        lips[l].inward.push(particle[w]);
        const start = particle.length + extraParticle.length;
        extraParticle.push(p, base + l * 2, base + l * 2 + 1);
        uvSrc.push(v, v, v);
        return start;
      };
      const uvSrc: number[] = [];
      for (const e of count.values()) {
        if (e.n !== 1) continue;
        const [i, j] = [lipVert(e.a, e.w), lipVert(e.b, e.w)];
        for (let r = 0; r < 2; r++) lipIndex.push(j + r, i + r, i + r + 1, j + r, i + r + 1, j + r + 1);
      }
      shared.topo = { particle: [...particle, ...extraParticle], index: [...index, ...lipIndex], lips, uvSrc };
    }
    const T = shared.topo;
    const nBase = pos.length / 3;
    const nor = normals(pos, index.map((v) => particle[v]), nBase);
    for (const l of T.lips) {
      const p = l.of * 3;
      const dir = [0, 0, 0];
      for (const q of l.inward) for (let k = 0; k < 3; k++) dir[k] += pos[q * 3 + k] - pos[p + k];
      const m = Math.hypot(...dir) || 1;
      const thick = Math.min(0.32, drape.thickness * 0.5);
      const a = [0, 1, 2].map((k) => pos[p + k] - nor[p + k] * thick);
      pos.push(...a, ...a.map((v, k) => v + (dir[k] / m) * 0.7 - nor[p + k] * 0.3));
    }
    for (const v of T.uvSrc) uvCm.push(uvCm[v * 2], uvCm[v * 2 + 1]);

    for (let i = 1; i < pos.length; i += 3) { bounds.bottom = Math.min(bounds.bottom, pos[i]); bounds.top = Math.max(bounds.top, pos[i]); }
    arrays[`p${si}`] = quantize(pos);
    if (d === refDraft) cmRef = uvCm;

    if (closureOf(item) === "buttons" && isTop) {
      const f = c.panels[0];
      const mid = f.cols / 2;
      const out: number[] = [];
      const yAt = (j: number) => -c.uv[f.at(mid, j) * 2 + 1];
      const gap = item.category === "coat" ? 13 : 9;
      for (let y = yAt(f.rows) + 2; y < yAt(0) - 9; y += gap) {
        let j = f.rows;
        while (j > 1 && yAt(j - 1) < y) j--;
        const t = (y - yAt(j)) / (yAt(j - 1) - yAt(j));
        const [p, q] = [c.particle[f.at(mid, j)] * 3, c.particle[f.at(mid, j - 1)] * 3];
        for (const src of [pos, nor]) for (let k = 0; k < 3; k++) out.push(src[p + k] + (src[q + k] - src[p + k]) * t);
      }
      arrays[`b${si}`] = Float32Array.from(out);
    }
  });

  /* Shared per-vertex data comes from the reference size. */
  const T = shared.topo!;
  const c = refDraft.cloth;
  const nRender = T.particle.length;
  const pad = 2;
  // Shelf-pack the panels into a square-ish atlas.
  const boxes = c.panels.map((p) => {
    const n = (p.cols + 1) * (p.rows + 1);
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let v = p.start; v < p.start + n; v++) {
      x0 = Math.min(x0, c.uv[v * 2]); x1 = Math.max(x1, c.uv[v * 2]);
      y0 = Math.min(y0, c.uv[v * 2 + 1]); y1 = Math.max(y1, c.uv[v * 2 + 1]);
    }
    return { p, x0, y0, w: x1 - x0, h: y1 - y0 };
  });
  const area = boxes.reduce((s, b) => s + (b.w + pad) * (b.h + pad), 0);
  const W = Math.max(...boxes.map((b) => b.w + 2 * pad), Math.sqrt(area) * 1.15);
  let [x, y, shelf] = [pad, pad, 0];
  const panels: PanelMeta[] = boxes.map((b) => {
    if (x + b.w + pad > W) { x = pad; y += shelf + pad; shelf = 0; }
    const m = { name: b.p.name, cols: b.p.cols, rows: b.p.rows, start: b.p.start, ox: x - b.x0, oy: y - b.y0 };
    x += b.w + pad;
    shelf = Math.max(shelf, b.h);
    return m;
  });
  const uvd = new Uint16Array(nRender * 2);
  const nPanel = c.uv.length / 2;
  const nTrim = nRender - nPanel - T.uvSrc.length;
  // collar, stand or hood get a strip of their own along the bottom
  const patchY = y + shelf + pad;
  let trimW = 0;
  let trimH = 0;
  for (let v = nPanel; v < nPanel + nTrim; v++) { trimW = Math.max(trimW, cmRef[v * 2]); trimH = Math.max(trimH, cmRef[v * 2 + 1]); }
  const H = patchY + trimH + pad;
  const trimScale = trimW > W - 2 * pad ? (W - 2 * pad) / trimW : 1;
  for (const m of panels) for (let v = m.start; v < m.start + (m.cols + 1) * (m.rows + 1); v++) {
    uvd[v * 2] = ((c.uv[v * 2] + m.ox) / W) * 65535;
    uvd[v * 2 + 1] = ((c.uv[v * 2 + 1] + m.oy) / H) * 65535;
  }
  for (let v = nPanel; v < nPanel + nTrim; v++) {
    uvd[v * 2] = ((pad + cmRef[v * 2] * trimScale) / W) * 65535;
    uvd[v * 2 + 1] = ((patchY + cmRef[v * 2 + 1]) / H) * 65535;
  }

  const za = new Uint8Array(nRender);
  const zb = new Uint8Array(nRender);
  const zw = new Uint8Array(nRender);
  const zoneFor = (anchors: [number, ZoneId][], d: number): [ZoneId, ZoneId, number] => {
    if (d <= anchors[0][0]) return [anchors[0][1], anchors[0][1], 0];
    for (let i = 1; i < anchors.length; i++) if (d <= anchors[i][0]) return [anchors[i - 1][1], anchors[i][1], smooth((d - anchors[i - 1][0]) / (anchors[i][0] - anchors[i - 1][0]))];
    const l = anchors[anchors.length - 1][1];
    return [l, l, 0];
  };
  const M = refDraft.marks;
  const kind = kindOf(item.category);
  const torso: [number, ZoneId][] =
    kind === "bottom" ? [[4, "waist"], [M.crotch * 0.6, "hips"], [M.crotch * 0.85, "hips"], [M.crotch + 5, "thigh"], ...(item.category === "shorts" ? [] : ([[M.crotch + M.inseam * 0.45, "thigh"], [M.crotch + M.inseam * 0.85, "inseam"]] as [number, ZoneId][]))]
    : kind === "skirt" ? [[3, "waist"], [M.hips, "hips"]]
    : [[M.underarm * 0.3, "shoulder"], [M.underarm * 0.85, "chest"], [M.underarm + 5, "chest"], ...([[M.waist, "waist"], [M.hips, "hips"]] as [number, ZoneId][]).filter(([d]) => d < M.length - 5 && d > M.underarm + 6), ...(kind === "top" ? ([[M.length - 1, "length"]] as [number, ZoneId][]) : [])];
  for (const m of panels) for (let j = 0; j <= m.rows; j++) for (let i = 0; i <= m.cols; i++) {
    const v = m.start + i + j * (m.cols + 1);
    let z: [ZoneId, ZoneId, number];
    if (m.name.startsWith("sleeve")) {
      const t = j / m.rows;
      z = sleevesOf(item) === "long" ? zoneFor([[0, "shoulder"], [0.12, "upperArm"], [0.4, "upperArm"], [0.85, "sleeve"]], t) : zoneFor([[0, "shoulder"], [0.35, "upperArm"]], t);
    } else z = zoneFor(torso, -c.uv[v * 2 + 1]);
    za[v] = ZONES.indexOf(z[0]); zb[v] = ZONES.indexOf(z[1]); zw[v] = Math.round(z[2] * 255);
  }
  for (let v = nPanel; v < nPanel + nTrim; v++) za[v] = zb[v] = ZONES.indexOf("neck");
  T.uvSrc.forEach((src, k) => {
    const v = nPanel + nTrim + k;
    uvd[v * 2] = uvd[src * 2]; uvd[v * 2 + 1] = uvd[src * 2 + 1];
    za[v] = za[src]; zb[v] = zb[src]; zw[v] = zw[src];
  });

  arrays.particle = Uint16Array.from(T.particle);
  arrays.index = nRender < 65536 ? Uint16Array.from(T.index) : Uint32Array.from(T.index);
  Object.assign(arrays, { uvd, za, zb, zw });

  const show = panels.filter((p) => ["front", "back", "sleeveL", "frontL", "backL"].includes(p.name));
  const nest = show.map((p) => ({
    panel: p.name,
    outlines: drafts.map((d) => {
      const at = (i: number, j: number): [number, number] => { const v = p.start + i + j * (p.cols + 1); return [Math.round(d.cloth.uv[v * 2] * 10) / 10, Math.round(-d.cloth.uv[v * 2 + 1] * 10) / 10]; };
      return [
        ...Array.from({ length: p.cols + 1 }, (_, i) => at(i, 0)),
        ...Array.from({ length: p.rows }, (_, j) => at(p.cols, j + 1)),
        ...Array.from({ length: p.cols }, (_, i) => at(p.cols - 1 - i, p.rows)),
        ...Array.from({ length: p.rows }, (_, j) => at(0, p.rows - 1 - j)),
      ];
    }),
  }));
  const meta: GarmentMeta = { sizes: sizes.map((s) => s.label), panels, atlas: { w: W, h: H }, trimY: patchY, marks: M, bounds, nest };
  return { arrays, meta };
}
