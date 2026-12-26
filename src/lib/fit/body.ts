import type { Profile } from "../data/schema";
import type { BodyMeasurements, Landmarks } from "../body/measure";
import type { FitBody } from "./engine";

/** Combines the profile with what only the 3D body knows (torso length, girth by height). */
export function fitBodyFrom(profile: Profile, measured: BodyMeasurements, L: Landmarks, trunk: [number, number][]): FitBody {
  const m = profile.measurements;
  return {
    measurements: { ...m, neck: m.neck ?? measured.neck, shoulderWidth: m.shoulderWidth ?? measured.shoulderWidth, armLength: m.armLength ?? measured.armLength, inseam: m.inseam ?? measured.inseam, thigh: m.thigh ?? measured.thigh },
    upperArm: m.upperArm ?? measured.upperArm,
    torso: L.neckBase[1] - L.crotch[1],
    waistToCrotch: L.waistY - L.crotch[1],
    neckToKnee: L.neckBase[1] - L.knee[1],
    waistToKnee: L.waistY - L.knee[1],
    trunk,
  };
}
