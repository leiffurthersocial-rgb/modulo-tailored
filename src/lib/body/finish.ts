import type { BaseModel } from "./model";
import { REGIONS } from "./model";
import { buildRig, measureBody, type BodyMeasurements, type Landmarks } from "./measure";
import type { AccuracyRow, FittedBody } from "./fit";

export interface AvatarMesh {
  positions: Float32Array;
  triangles: Uint32Array;
  /** signed distance in mm to the edge of the plain base layer; positive = covered */
  baseLayer: Int8Array;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Turns the fitted anatomy into a shop mannequin: smooths the area under a plain
 * base layer (tank and shorts), then re-measures the smoothed mesh so the accuracy
 * report describes exactly what is displayed.
 */
export function finishAvatar(m: BaseModel, body: FittedBody): { mesh: AvatarMesh; positions: Float32Array; measured: BodyMeasurements; landmarks: Landmarks; report: AccuracyRow[] } {
  const pos = body.positions.slice();
  const L = body.landmarks;
  const quads = m.faces.body;
  const verts = [...new Set(quads)];
  const nb = new Map<number, Set<number>>(verts.map((v) => [v, new Set()]));
  for (let f = 0; f < quads.length; f += 4)
    for (let k = 0; k < 4; k++) {
      const a = quads[f + k];
      const b = quads[f + ((k + 1) & 3)];
      if (a !== b) { nb.get(a)!.add(b); nb.get(b)!.add(a); }
    }
  const R = REGIONS.length;
  const arm = (v: number) => (m.weights[v * R + 3] + m.weights[v * R + 4] + m.weights[v * R + 5]) / 255;
  const top = L.acromion[1] - 1;
  const shortsHem = L.crotch[1] - 9;
  const mask = new Float32Array(m.nVerts);
  for (const v of verts) {
    const y = pos[v * 3 + 1];
    mask[v] = smoothstep(shortsHem - 2, shortsHem + 3, y) * (1 - smoothstep(top - 3, top + 2, y)) * (1 - smoothstep(0.1, 0.5, arm(v)));
  }
  // Taubin smoothing: removes small detail without shrinking the volume.
  const next = pos.slice();
  for (let it = 0; it < 170; it++) {
    const k = it % 2 === 0 ? 0.55 : -0.57;
    for (const v of verts) {
      if (mask[v] < 0.01) continue;
      const n = nb.get(v)!;
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (const u of n) s += pos[u * 3 + c];
        next[v * 3 + c] = pos[v * 3 + c] + k * mask[v] * (s / n.size - pos[v * 3 + c]);
      }
    }
    pos.set(next);
  }

  const { values, landmarks } = measureBody(m, buildRig(m), pos);
  const report = body.report.map((r) => ({ ...r, actual: values[r.key], diff: values[r.key] - r.target }));

  // Compact mesh: body plus eyeballs.
  const map = new Map<number, number>();
  const tris: number[] = [];
  const use = (v: number) => { if (!map.has(v)) map.set(v, map.size); return map.get(v)!; };
  for (const q of [quads, m.faces["l-eye"], m.faces["r-eye"]])
    for (let f = 0; f < q.length; f += 4) {
      const [a, b, c, d] = [use(q[f]), use(q[f + 1]), use(q[f + 2]), use(q[f + 3])];
      tris.push(a, b, c);
      if (d !== c) tris.push(a, c, d);
    }
  const positions = new Float32Array(map.size * 3);
  const baseLayer = new Int8Array(map.size);
  const armpitY = L.chestY + 2;
  const layerDistance = (v: number) => {
    const [x, y, z] = [Math.abs(pos[v * 3]), pos[v * 3 + 1], pos[v * 3 + 2]];
    const front = smoothstep(-3, 3, z - L.neckBase[2]);
    const neckline = L.neckBase[1] - 5 - 6 * front + Math.max(0, x - 5) ** 2 * 0.28;
    const armhole = L.acromion[0] - 2.5 - x + Math.max(0, armpitY - y) * 2;
    const cm = Math.min(y - shortsHem, neckline - y, armhole, (0.35 - arm(v)) * 25);
    return Math.max(-120, Math.min(120, Math.round(cm * 10)));
  };
  for (const [v, i] of map) {
    positions.set(pos.subarray(v * 3, v * 3 + 3), i * 3);
    baseLayer[i] = nb.has(v) ? layerDistance(v) : -120;
  }
  return { mesh: { positions, triangles: Uint32Array.from(tris), baseLayer }, positions: pos, measured: values, landmarks, report };
}
