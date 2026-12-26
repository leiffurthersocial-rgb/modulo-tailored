import { beforeAll, expect, test } from "vitest";
import type { Category, Profile } from "@/lib/data/schema";
import { buildAvatar } from "@/lib/body/avatar";
import { loadItems } from "@/lib/data/load";
import { assembleGarment } from "@/lib/garment/assemble";
import { bodyShape, type BodyShape } from "@/lib/garment/bodyshape";
import { sampleSdf } from "@/lib/garment/sdf";
import { POS_SCALE } from "@/lib/pack";

/** Drapes the example of each category in every size and checks it against the body. */
type Body = Pick<Profile, "baseShape" | "measurements">;
const EXAMPLE: Body = { baseShape: "neutral", measurements: { height: 176, weight: 70, neck: 36, shoulderWidth: 40, chest: 94, waist: 78, hips: 97, armLength: 59, inseam: 80, thigh: 55.5, calf: 36.5 } };

export function checkGarments(categories: Category[], who = EXAMPLE) {
  let B: BodyShape;
  beforeAll(() => {
    B = bodyShape(buildAvatar(who));
  });

  test.each(loadItems().filter((i) => i.isDemo && categories.includes(i.category)).map((i) => [i.category, i] as const))("%s: sizes differ and nothing clips the body", (_, item) => {
    const { arrays, meta } = assembleGarment(item, B);
    const lips = 0.35; // hems fold inwards by up to this much
    const out = new Float64Array(4);
    const widths = meta.sizes.map((_s, i) => {
      const p = arrays[`p${i}`];
      let inside = 0;
      let [lo, hi, bottom] = [Infinity, -Infinity, Infinity];
      for (let v = 0; v < p.length; v += 3) {
        sampleSdf(B.sdf, p[v] / POS_SCALE, p[v + 1] / POS_SCALE, p[v + 2] / POS_SCALE, out);
        if (out[0] < -lips) inside++;
        lo = Math.min(lo, p[v + 2]); hi = Math.max(hi, p[v + 2]); bottom = Math.min(bottom, p[v + 1]);
      }
      expect(inside / (p.length / 3), `${meta.sizes[i]}: share of points inside the body`).toBeLessThan(0.002);
      expect(bottom / POS_SCALE).toBeGreaterThan(-0.5);
      return p;
    });
    // the same vertices in another size sit somewhere else
    const [a, b] = [widths[0], widths[widths.length - 1]];
    let move = 0;
    for (let v = 0; v < a.length; v++) move = Math.max(move, Math.abs(a[v] - b[v]) / POS_SCALE);
    expect(move).toBeGreaterThan(2);
    for (let i = 0; i < arrays.index.length; i++) if (arrays.index[i] >= arrays.particle.length) throw new Error("index out of range");
  });
}
