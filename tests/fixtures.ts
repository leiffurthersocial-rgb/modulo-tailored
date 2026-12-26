import { itemSchema, type Item, type SizeRow } from "@/lib/data/schema";
import type { FitBody } from "@/lib/fit/engine";

export const body: FitBody = {
  measurements: { height: 176, weight: 70, neck: 36, shoulderWidth: 40, chest: 94, waist: 78, hips: 97, armLength: 59, inseam: 80, thigh: 55.5, calf: 36.5 },
  upperArm: 29,
  torso: 71,
  waistToCrotch: 31.5,
  neckToKnee: 104,
  waistToKnee: 64,
  trunk: [[0, 97], [3, 97], [12, 94], [20, 87], [26, 81], [31.5, 78], [40, 84], [50, 94]],
};

export function make(over: Omit<Partial<Item>, "sizeChart"> & { sizes: SizeRow[] }): Item {
  const { sizes, ...rest } = over;
  return itemSchema.parse({
    slug: "test", name: "Test", brand: "Test", category: "tshirt", url: null, price: null, added: "2026-01-01", isDemo: true,
    color: { name: "White", hex: "#ffffff" },
    fabric: { kind: "jersey", composition: "cotton", stretchPct: 15 },
    fit: { intended: "regular" },
    sizeChart: { source: "test", sourceUrl: null, sizes },
    estimates: [],
    ...rest,
  });
}
export const tee = (label: string, chest: number, more: SizeRow["garment"] = {}): SizeRow => ({
  label, garment: { chest, shoulder: 41.5 + (chest - 104) / 4, length: 72 + (chest - 104) / 3, upperArm: 37 + (chest - 104) / 3, sleeve: 21, waist: chest - 1, hem: chest, ...more },
});
export const trousers = (label: string, waist: number, more: SizeRow["garment"] = {}): SizeRow => ({
  label, garment: { waist, hips: waist + 18, thigh: 62 + (waist - 85) * 0.6, rise: 27, inseam: 80, knee: 44, legOpening: 38, ...more },
});
