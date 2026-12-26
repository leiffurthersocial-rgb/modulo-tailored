import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Build-time only: the vendored CC0 MakeHuman mesh and its morph targets. */
export const REGIONS = ["torso", "head", "clavicle", "upperArm", "lowerArm", "hand", "upperLeg", "lowerLeg", "foot"] as const;
export type Region = (typeof REGIONS)[number];

interface Meta {
  nVerts: number;
  positions: number;
  weights: number;
  deltaScale: number;
  faces: Record<string, { offset: number; count: number }>;
  joints: Record<string, number[]>;
  targets: Record<string, { n: number; index: number; delta: number }>;
}
export interface Target {
  index: Uint16Array;
  delta: Int16Array;
}
export interface BaseModel {
  nVerts: number;
  positions: Float32Array;
  /** nVerts × REGIONS.length, 0–255 */
  weights: Uint8Array;
  /** quads, 4 indices per face */
  faces: Record<"body" | "tights" | "skirt" | "l-eye" | "r-eye", Uint16Array>;
  joints: Record<string, number[]>;
  targets: Record<string, Target>;
  deltaScale: number;
}

let cached: BaseModel | undefined;

export function loadModel(root = process.cwd()): BaseModel {
  if (cached) return cached;
  const dir = join(root, "vendor/makehuman");
  const meta = JSON.parse(readFileSync(join(dir, "model.json"), "utf8")) as Meta;
  const file = readFileSync(join(dir, "model.bin"));
  const buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
  const targets: Record<string, Target> = {};
  for (const [k, t] of Object.entries(meta.targets))
    targets[k] = { index: new Uint16Array(buf, t.index, t.n), delta: new Int16Array(buf, t.delta, t.n * 3) };
  const faces = Object.fromEntries(
    Object.entries(meta.faces).map(([k, f]) => [k, new Uint16Array(buf, f.offset, f.count * 4)]),
  ) as BaseModel["faces"];
  cached = {
    nVerts: meta.nVerts,
    positions: new Float32Array(buf, meta.positions, meta.nVerts * 3),
    weights: new Uint8Array(buf, meta.weights, meta.nVerts * REGIONS.length),
    faces,
    joints: meta.joints,
    targets,
    deltaScale: meta.deltaScale,
  };
  return cached;
}

/** Shape controls the solver may move. Each measure-* control is signed: negative uses the "decr" target. */
export const MEASURE_CONTROLS = [
  "bust-circ", "underbust-circ", "waist-circ", "hips-circ", "neck-circ", "shoulder-dist", "frontchest-dist",
  "napetowaist-dist", "waisttohip-dist", "neck-height", "upperarm-circ", "wrist-circ", "upperarm-length",
  "lowerarm-length", "thigh-circ", "knee-circ", "calf-circ", "ankle-circ", "upperleg-height", "lowerleg-height",
] as const;

export interface ShapeParams {
  /** 0 = female, 1 = male */
  gender: number;
  /** 0–1, 0.5 = average */
  muscle: number;
  weight: number;
  controls: number[];
}

const tri = (v: number) => {
  const x = Math.min(1, Math.max(0, v));
  return { min: Math.max(0, 1 - 2 * x), average: 1 - Math.abs(2 * x - 1), max: Math.max(0, 2 * x - 1) };
};

/** Applies the morph targets. Result is in decimetres, un-scaled. */
export function morph(model: BaseModel, p: ShapeParams, out = new Float32Array(model.nVerts * 3)): Float32Array {
  out.set(model.positions);
  const add = (name: string, w: number) => {
    if (Math.abs(w) < 1e-6) return;
    const t = model.targets[name];
    if (!t) return;
    const k = w / model.deltaScale;
    for (let i = 0, n = t.index.length; i < n; i++) {
      const v = t.index[i] * 3;
      out[v] += t.delta[i * 3] * k;
      out[v + 1] += t.delta[i * 3 + 1] * k;
      out[v + 2] += t.delta[i * 3 + 2] * k;
    }
  };
  const mus = tri(p.muscle);
  const wei = tri(p.weight);
  for (const [sex, gw] of [["female", 1 - p.gender], ["male", p.gender]] as const) {
    for (const origin of ["african", "asian", "caucasian"]) add(`${origin}-${sex}-young`, gw / 3);
    for (const [m, mw] of Object.entries(mus))
      for (const [w, ww] of Object.entries(wei)) add(`universal-${sex}-young-${m}muscle-${w}weight`, gw * mw * ww);
  }
  MEASURE_CONTROLS.forEach((c, i) => {
    const v = p.controls[i];
    add(`measure-${c}-${v >= 0 ? "incr" : "decr"}`, Math.abs(v));
  });
  return out;
}
