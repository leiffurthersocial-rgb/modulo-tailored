import { test } from "vitest";
import { checkAvatar } from "./check-avatar";

test("a heavier body with only the required measurements", () => checkAvatar("neutral", { height: 172, chest: 116, waist: 108, hips: 116 }, 1));
