import { REGIONS, type BaseModel } from "./model";
import { jointAt } from "./measure";

const R = REGIONS.length;
const idx = (r: (typeof REGIONS)[number]) => REGIONS.indexOf(r);

/** Degrees. Lowers MakeHuman's ~45° arms into a relaxed A-pose, straightens the forearms, narrows the stance. */
export const POSE = { armDown: 17, forearmBack: 26, legsIn: 3.2 };

/** Minimal linear-blend skinning for arms and legs. Edits `pos` in place. */
export function applyPose(m: BaseModel, pos: Float32Array): Float32Array {
  for (const side of ["l", "r"] as const) {
    const sx = side === "l" ? 1 : -1;
    const shoulder = jointAt(m, pos, `${side}-shoulder`);
    const elbow = jointAt(m, pos, `${side}-elbow`);
    const a = (-POSE.armDown * Math.PI) / 180 * sx;
    const b = (POSE.forearmBack * Math.PI) / 180;
    const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    for (let v = 0; v < m.nVerts; v++) {
      const x0 = pos[v * 3];
      if (x0 * sx <= 0) continue;
      const wLower = (m.weights[v * R + idx("lowerArm")] + m.weights[v * R + idx("hand")]) / 255;
      const wArm = Math.min(1, m.weights[v * R + idx("upperArm")] / 255 + wLower);
      if (wArm < 0.003) continue;
      let [x, y, z] = [x0, pos[v * 3 + 1], pos[v * 3 + 2]];
      if (wLower > 0) {
        // about the x axis through the elbow: brings the hand back beside the thigh
        const dy = y - elbow[1];
        const dz = z - elbow[2];
        y += wLower * (elbow[1] + dy * cb - dz * sb - y);
        z += wLower * (elbow[2] + dy * sb + dz * cb - z);
      }
      const dx = x - shoulder[0];
      const dy = y - shoulder[1];
      x += wArm * (shoulder[0] + dx * ca - dy * sa - x);
      y += wArm * (shoulder[1] + dx * sa + dy * ca - y);
      pos[v * 3] = x;
      pos[v * 3 + 1] = y;
      pos[v * 3 + 2] = z;
    }
    const hip = jointAt(m, pos, `${side}-upper-leg`);
    const l = (-POSE.legsIn * Math.PI) / 180 * sx;
    const [cl, sl] = [Math.cos(l), Math.sin(l)];
    for (let v = 0; v < m.nVerts; v++) {
      const x = pos[v * 3];
      if (x * sx <= 0) continue;
      const wLeg = Math.min(1, (m.weights[v * R + idx("upperLeg")] + m.weights[v * R + idx("lowerLeg")] + m.weights[v * R + idx("foot")]) / 255);
      if (wLeg < 0.003) continue;
      const dx = x - hip[0];
      const dy = pos[v * 3 + 1] - hip[1];
      pos[v * 3] += wLeg * (hip[0] + dx * cl - dy * sl - x);
      pos[v * 3 + 1] += wLeg * (hip[1] + dx * sl + dy * cl - pos[v * 3 + 1]);
    }
  }
  return pos;
}
