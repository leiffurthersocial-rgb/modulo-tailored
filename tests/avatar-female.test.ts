import { test } from "vitest";
import { checkAvatar } from "./check-avatar";

test("a petite female-based body matches its measurements", () =>
  checkAvatar("female", { height: 160, weight: 54, neck: 31, shoulderWidth: 36, chest: 85, waist: 67, hips: 93, armLength: 53, inseam: 73, thigh: 53, calf: 34.5 }));
