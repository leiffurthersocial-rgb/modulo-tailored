import { expect } from "vitest";
import { buildAvatar } from "@/lib/body/avatar";
import type { Profile } from "@/lib/data/schema";

/** The displayed mesh, measured with a virtual tape, must match the profile. */
export function checkAvatar(baseShape: Profile["baseShape"], measurements: Profile["measurements"], toleranceCm = 0.5) {
  const { report } = buildAvatar({ baseShape, measurements });
  expect(report.length).toBe(Object.keys(measurements).filter((k) => k !== "shoeSizeEU").length);
  for (const r of report) expect(Math.abs(r.diff), `${r.key}: wanted ${r.target}, mesh has ${r.actual.toFixed(2)}`).toBeLessThan(r.key === "weight" ? 3 : toleranceCm);
}
