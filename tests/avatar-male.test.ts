import { test } from "vitest";
import { checkAvatar } from "./check-avatar";

test("a tall male-based body matches its measurements", () =>
  checkAvatar("male", { height: 190, weight: 84, neck: 39, shoulderWidth: 44, chest: 101, waist: 84, hips: 101, armLength: 65, inseam: 87, thigh: 58, calf: 38.5, shoeSizeEU: 45 }));
