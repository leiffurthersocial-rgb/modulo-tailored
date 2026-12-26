import { MEASURE_CONTROLS, morph, type BaseModel, type ShapeParams } from "./model";
import { buildRig, measureBody, type BodyMeasurements, type Landmarks, type MeasureKey } from "./measure";
import { applyPose } from "./pose";

export type BodyTargets = { height: number } & Partial<Omit<BodyMeasurements, "height">>;

export interface FittedBody {
  params: ShapeParams;
  /** all base-mesh vertices (body + helper shells), cm, feet on y = 0, posed */
  positions: Float32Array;
  measured: BodyMeasurements;
  landmarks: Landmarks;
  report: AccuracyRow[];
}
export interface AccuracyRow {
  key: MeasureKey;
  target: number;
  actual: number;
  diff: number;
}

/** Tolerance per measure: how strongly the solver insists on it (cm, kg). */
const SIGMA: Partial<Record<MeasureKey, number>> = { weight: 2.5, wrist: 0.6, backLength: 0.8, rise: 0.8, knee: 0.6 };
const CONTROL_LIMIT = 1.6;

/** Typical proportions, used as a gentle pull for anything the profile does not say. [value, looseness in cm] */
const typical = (t: BodyTargets): Partial<Record<MeasureKey, [number, number]>> => ({
  ...(t.chest && { upperArm: [t.chest * 0.31, 0.8], neck: [t.chest * 0.385, 1.2] }),
  ...(t.hips && { thigh: [t.hips * 0.575, 1.2] }),
  wrist: [t.height * 0.093, 0.6],
  shoulderWidth: [t.height * 0.23, 1.5],
  armLength: [t.height * 0.335, 1.5],
  inseam: [t.height * 0.455, 1.5],
  knee: [(t.thigh ?? (t.hips ?? 97) * 0.575) * 0.67, 1],
  calf: [(t.thigh ?? (t.hips ?? 97) * 0.575) * 0.66, 1.2],
});

/** Finds the morph weights whose tape measurements match the profile (damped Gauss-Newton). */
export function fitBody(model: BaseModel, targets: BodyTargets, gender: number, start?: ShapeParams, iterations = 9): FittedBody {
  const rig = buildRig(model);
  const keys = (Object.keys(targets) as MeasureKey[]).filter((k) => k !== "height" && targets[k] != null);
  const soft = (Object.entries(typical(targets)) as [MeasureKey, [number, number]][]).filter(([k]) => targets[k] == null);
  const nC = MEASURE_CONTROLS.length;
  const n = nC + 2;
  const x = new Float64Array(n);
  x[0] = 0.5;
  x[1] = 0.5;
  if (start) x.set([start.muscle, start.weight, ...start.controls]);
  const scratch = new Float32Array(model.nVerts * 3);

  const params = (v: Float64Array): ShapeParams => ({ gender, muscle: v[0], weight: v[1], controls: Array.from(v.subarray(2)) });
  const build = (v: Float64Array) => {
    const pos = applyPose(model, morph(model, params(v), scratch));
    let lo = Infinity;
    let hi = -Infinity;
    for (const i of rig.bodyVerts) {
      const y = pos[i * 3 + 1];
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    // Height is matched exactly by uniform scale; every other measure is solved around it.
    const s = targets.height / (hi - lo);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] *= s;
      pos[i + 1] = (pos[i + 1] - lo) * s;
      pos[i + 2] *= s;
    }
    return pos;
  };
  const residual = (v: Float64Array) => {
    const { values } = measureBody(model, rig, build(v));
    const r = keys.map((k) => {
      const d = (values[k] - targets[k]!) / (SIGMA[k] ?? 0.25);
      return Number.isFinite(d) ? d : 50;
    });
    for (const [k, [v0, loose]] of soft) r.push(Number.isFinite(values[k]) ? (values[k] - v0) / loose : 20);
    // Prior: stay close to an average, plausible body where the profile leaves freedom.
    r.push((v[0] - 0.5) * 1.5, (v[1] - 0.5) * 1.0);
    for (let i = 0; i < nC; i++) r.push(v[i + 2] * 0.35);
    return r;
  };
  const clamp = (v: Float64Array) => {
    for (let i = 0; i < n; i++) v[i] = i < 2 ? Math.min(1, Math.max(0, v[i])) : Math.min(CONTROL_LIMIT, Math.max(-CONTROL_LIMIT, v[i]));
    return v;
  };
  const cost = (r: number[]) => r.reduce((a, b) => a + b * b, 0);

  let r = residual(x);
  let c = cost(r);
  let damping = 0.05;
  for (let it = 0; it < iterations; it++) {
    const J: number[][] = [];
    for (let j = 0; j < n; j++) {
      const h = j < 2 ? 0.05 : 0.12;
      const y = x.slice();
      const dir = y[j] + h > (j < 2 ? 1 : CONTROL_LIMIT) ? -h : h;
      y[j] += dir;
      const rj = residual(y);
      J.push(rj.map((v, i) => (v - r[i]) / dir));
    }
    const before = c;
    for (let tries = 0; tries < 5; tries++) {
      const A = Array.from({ length: n }, (_, a) => Array.from({ length: n + 1 }, (_, b) => (b === n ? -J[a].reduce((s, v, i) => s + v * r[i], 0) : J[a].reduce((s, v, i) => s + v * J[b][i], 0) + (a === b ? damping : 0))));
      const step = solve(A);
      const y = clamp(Float64Array.from(x, (v, i) => v + step[i]));
      const ry = residual(y);
      const cy = cost(ry);
      if (cy < c) { x.set(y); r = ry; c = cy; damping *= 0.3; break; }
      damping *= 6;
    }
    if (before - c < 1e-3 * before) break;
  }

  const positions = build(x).slice();
  const { values, landmarks } = measureBody(model, rig, positions);
  const report = (["height", ...keys] as MeasureKey[]).map((key) => ({ key, target: targets[key]!, actual: values[key], diff: values[key] - targets[key]! }));
  return { params: params(x), positions, measured: values, landmarks, report };
}

/** Gaussian elimination with partial pivoting on an augmented matrix. */
function solve(A: number[][]): number[] {
  const n = A.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = A[i][n];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / A[i][i];
  }
  return x;
}
