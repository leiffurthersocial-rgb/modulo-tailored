import { describe, expect, test } from "vitest";
import { itemSchema, profileSchema } from "@/lib/data/schema";
import { loadItems, loadProfile } from "@/lib/data/load";
import { fitItem } from "@/lib/fit/engine";
import { body, make, tee } from "./fixtures";

test("the committed profile and items are valid and every item gets a recommendation", () => {
  const { profile } = loadProfile();
  expect(profileSchema.safeParse(profile).success).toBe(true);
  for (const item of loadItems()) expect(item.sizeChart.sizes.map((s) => s.label)).toContain(fitItem(item, body, "regular").recommended);
});
describe("item schema", () => {
  const good = make({ sizes: [tee("M", 104)] });
  test("refuses duplicate sizes", () => expect(itemSchema.safeParse({ ...good, sizeChart: { ...good.sizeChart, sizes: [tee("M", 100), tee("M", 104)] } }).success).toBe(false));
  test("refuses a real product without a link", () => expect(itemSchema.safeParse({ ...good, isDemo: false }).success).toBe(false));
  test("refuses unknown fields, so typos do not go unnoticed", () => expect(itemSchema.safeParse({ ...good, pirce: 10 }).success).toBe(false));
  test("needs an estimates list, even an empty one", () => { const { estimates: _, ...rest } = good; expect(itemSchema.safeParse(rest).success).toBe(false); });
});
