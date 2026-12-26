import { finishAvatar } from "./finish";
import { fitBody, type BodyTargets } from "./fit";
import { loadModel } from "./model";
import type { Profile } from "../data/schema";

const GENDER = { female: 0, neutral: 0.5, male: 1 } as const;

/** Profile in, measured mannequin out. */
export function buildAvatar(profile: Pick<Profile, "baseShape" | "measurements">) {
  const model = loadModel();
  // Shoe size is kept for reference only, everything else is a tape measurement.
  const targets: BodyTargets & { shoeSizeEU?: number } = { ...profile.measurements };
  delete targets.shoeSizeEU;
  const gender = GENDER[profile.baseShape];
  const first = fitBody(model, targets, gender);
  const draft = finishAvatar(model, first);
  // Smoothing shifts the tape by a few millimetres, so aim the second pass off by that much.
  const aim: BodyTargets = { ...targets };
  for (const r of draft.report) if (r.key !== "height") aim[r.key] = r.target - r.diff;
  const done = finishAvatar(model, fitBody(model, aim, gender, first.params, 2));
  const report = done.report.map((r) => ({ ...r, target: targets[r.key]!, diff: r.actual - targets[r.key]! }));
  return { model, ...done, report };
}
export type Avatar = ReturnType<typeof buildAvatar>;
