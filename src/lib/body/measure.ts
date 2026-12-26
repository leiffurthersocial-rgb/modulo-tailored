import { REGIONS, type BaseModel } from "./model";
import { slice, tape, type Loop, type Vec3 } from "./slice";

/** All lengths in cm, weight in kg. Definitions match the notes in data/profile.json. */
export interface BodyMeasurements {
  height: number;
  weight: number;
  neck: number;
  shoulderWidth: number;
  chest: number;
  waist: number;
  hips: number;
  armLength: number;
  upperArm: number;
  wrist: number;
  inseam: number;
  thigh: number;
  knee: number;
  calf: number;
  /** nape (C7) to waistline along the back, straight */
  backLength: number;
  /** waistline to crotch, vertical */
  rise: number;
}
export type MeasureKey = keyof BodyMeasurements;

export interface Landmarks {
  floor: number;
  crotch: Vec3;
  waistY: number;
  hipY: number;
  chestY: number;
  nape: Vec3;
  neckBase: Vec3;
  neckAxis: Vec3;
  acromion: Vec3;
  shoulder: Vec3;
  elbow: Vec3;
  wrist: Vec3;
  hip: Vec3;
  knee: Vec3;
  ankle: Vec3;
  thighY: number;
  calfY: number;
}

const DENSITY = 0.985; // kg per litre, whole body including lung air

/** Vertex sets and indices that depend only on topology, found once on the neutral mesh. */
export interface Rig {
  bodyVerts: number[];
  level: Record<string, number[]>;
  acromion: number;
  nape: number;
  midline: number[];
}

const w = (m: BaseModel, v: number, r: (typeof REGIONS)[number]) => m.weights[v * REGIONS.length + REGIONS.indexOf(r)] / 255;

export function buildRig(m: BaseModel): Rig {
  const pos = m.positions;
  const bodyVerts = [...new Set(m.faces.body)];
  const inBody = new Set(bodyVerts);
  // The vertices a circumference morph moves most mark the level where that tape sits.
  const level: Rig["level"] = {};
  for (const k of ["bust", "waist", "hips", "neck", "calf", "upperarm", "wrist", "knee"]) {
    const t = m.targets[`measure-${k}-circ-incr`];
    const mag = Array.from(t.index, (v, i) => [v, Math.hypot(t.delta[i * 3], t.delta[i * 3 + 2])] as const)
      .filter(([v]) => inBody.has(v) && pos[v * 3] > -1e-4)
      .sort((a, b) => b[1] - a[1]);
    const cut = mag[0][1] * 0.85;
    level[k] = mag.filter(([, d]) => d >= cut).map(([v]) => v);
  }
  // Shoulder tip (acromion): top of the shoulder, about 1.5 cm outside the joint centre.
  const sh = jointAt(m, pos, "l-shoulder");
  let acromion = -1;
  let best = Infinity;
  for (const v of bodyVerts) {
    const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    if (y < sh[1] + 0.15) continue;
    const d = Math.hypot(x - sh[0] - 0.15, z - sh[2]);
    if (d < best) { best = d; acromion = v; }
  }
  // Nape: back of the neck base on the midline.
  const nb = jointAt(m, pos, "neck");
  let nape = -1;
  let nd = Infinity;
  for (const v of bodyVerts) {
    if (Math.abs(pos[v * 3]) > 0.02 || pos[v * 3 + 2] > nb[2]) continue;
    const d = Math.abs(pos[v * 3 + 1] - nb[1]);
    if (d < nd) { nd = d; nape = v; }
  }
  const midline = bodyVerts.filter((v) => Math.abs(pos[v * 3]) < 0.02 && w(m, v, "head") < 0.1);
  return { bodyVerts, level, acromion, nape, midline };
}

export function jointAt(m: BaseModel, pos: ArrayLike<number>, name: string): Vec3 {
  const vs = m.joints[name];
  const s: Vec3 = [0, 0, 0];
  for (const v of vs) for (let k = 0; k < 3; k++) s[k] += pos[v * 3 + k] / vs.length;
  return s;
}

const vert = (pos: ArrayLike<number>, v: number): Vec3 => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nearest = (loops: Loop[], x: number, y: number) =>
  loops.reduce<Loop | undefined>((a, l) => (!a || Math.hypot(l.cx - x, l.cy - y) < Math.hypot(a.cx - x, a.cy - y) ? l : a), undefined);

/** Measures a posed mesh the way a person with a tape would. Positions in cm, y up. */
export function measureBody(m: BaseModel, rig: Rig, pos: Float32Array): { values: BodyMeasurements; landmarks: Landmarks } {
  const quads = m.faces.body;
  const meanY = (vs: number[]) => vs.reduce((a, v) => a + pos[v * 3 + 1], 0) / vs.length;
  let top = -Infinity;
  let floor = Infinity;
  for (const v of rig.bodyVerts) {
    const y = pos[v * 3 + 1];
    if (y > top) top = y;
    if (y < floor) floor = y;
  }
  const J = (n: string) => jointAt(m, pos, n);
  const [shoulder, elbow, wrist, hip, knee, ankle] = ["l-shoulder", "l-elbow", "l-hand", "l-upper-leg", "l-knee", "l-ankle"].map(J);
  const neckBase = J("neck");
  const neckAxis = sub(J("head"), neckBase);

  // Crotch: lowest midline point of the trunk.
  let crotch: Vec3 = [0, Infinity, 0];
  for (const v of rig.midline) if (pos[v * 3 + 1] < crotch[1]) crotch = vert(pos, v);

  const horizontal = (y: number, x = 0) => {
    const z = x === 0 ? hip[2] : knee[2];
    return tape(nearest(slice(pos, quads, [x, y, z], [0, 1, 0]), 0, 0));
  };
  const widest = (y: number, range: number, x = 0) => {
    let best = { c: -Infinity, y };
    for (let i = -3; i <= 3; i++) {
      const c = horizontal(y + (i * range) / 3, x);
      if (c > best.c) best = { c, y: y + (i * range) / 3 };
    }
    return best;
  };
  const around = (vs: number[], a: Vec3, b: Vec3) => {
    const n = sub(b, a);
    const len2 = n[0] ** 2 + n[1] ** 2 + n[2] ** 2;
    const t = vs.reduce((s, v) => {
      const p = sub(vert(pos, v), a);
      return s + (p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) / len2 / vs.length;
    }, 0);
    const o: Vec3 = [a[0] + n[0] * t, a[1] + n[1] * t, a[2] + n[2] * t];
    return tape(nearest(slice(pos, quads, o, n), 0, 0));
  };

  const chestY = meanY(rig.level.bust);
  const waistY = meanY(rig.level.waist);
  const hips = widest(meanY(rig.level.hips), 3);
  const thighY = crotch[1] - 4;
  const calf = widest(meanY(rig.level.calf), 3, knee[0]);
  const nape = vert(pos, rig.nape);
  const acromion = vert(pos, rig.acromion);

  let vol = 0;
  for (let f = 0; f < quads.length; f += 4) {
    const [a, b, c, d] = [quads[f] * 3, quads[f + 1] * 3, quads[f + 2] * 3, quads[f + 3] * 3];
    for (const [p, q, r] of [[a, b, c], [a, c, d]])
      vol += pos[p] * (pos[q + 1] * pos[r + 2] - pos[q + 2] * pos[r + 1]) + pos[p + 1] * (pos[q + 2] * pos[r] - pos[q] * pos[r + 2]) + pos[p + 2] * (pos[q] * pos[r + 1] - pos[q + 1] * pos[r]);
  }

  return {
    values: {
      height: top - floor,
      weight: (Math.abs(vol) / 6 / 1000) * DENSITY,
      neck: around(rig.level.neck, neckBase, [neckBase[0] + neckAxis[0], neckBase[1] + neckAxis[1], neckBase[2] + neckAxis[2]]),
      shoulderWidth: acromion[0] * 2,
      chest: horizontal(chestY),
      waist: horizontal(waistY),
      hips: hips.c,
      armLength: dist(acromion, elbow) + dist(elbow, wrist),
      upperArm: around(rig.level.upperarm, shoulder, elbow),
      wrist: around(rig.level.wrist, elbow, wrist),
      inseam: crotch[1] - floor,
      thigh: horizontal(thighY, hip[0]),
      knee: horizontal(meanY(rig.level.knee), knee[0]),
      calf: calf.c,
      backLength: nape[1] - waistY,
      rise: waistY - crotch[1],
    },
    landmarks: {
      floor, crotch, waistY, hipY: hips.y, chestY, nape, neckBase, neckAxis, acromion, shoulder, elbow, wrist, hip, knee, ankle, thighY, calfY: calf.y,
    },
  };
}
