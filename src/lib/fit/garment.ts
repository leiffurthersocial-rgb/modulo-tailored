import type { Category, Fit, GarmentKey, GarmentMeasures, Item, SizeRow } from "../data/schema";

export type Kind = "top" | "bottom" | "dress" | "skirt";
export const kindOf = (c: Category): Kind =>
  c === "dress" ? "dress" : c === "skirt" ? "skirt" : c === "trousers" || c === "jeans" || c === "shorts" ? "bottom" : "top";

const KEYS: Record<Kind, GarmentKey[]> = {
  top: ["chest", "waist", "hem", "shoulder", "length", "sleeve", "upperArm", "cuff", "neck"],
  dress: ["chest", "waist", "hips", "hem", "shoulder", "length", "sleeve", "upperArm", "cuff", "neck"],
  bottom: ["waist", "hips", "rise", "inseam", "thigh", "knee", "legOpening"],
  skirt: ["waist", "hips", "length", "hem"],
};

/** Room in cm a garment of this cut usually has over the body it is made for. */
export const EASE: Record<"tee" | "shirt" | "knit" | "jacket" | "coat" | "dress", Record<Fit, number>> = {
  tee: { slim: 4, regular: 10, relaxed: 17, oversized: 26 },
  shirt: { slim: 8, regular: 14, relaxed: 20, oversized: 28 },
  knit: { slim: 6, regular: 12, relaxed: 19, oversized: 28 },
  jacket: { slim: 10, regular: 16, relaxed: 22, oversized: 30 },
  coat: { slim: 12, regular: 18, relaxed: 25, oversized: 34 },
  dress: { slim: 3, regular: 8, relaxed: 14, oversized: 22 },
};
export const HIP_EASE: Record<Fit, number> = { slim: 2, regular: 6, relaxed: 12, oversized: 19 };
export const THIGH_EASE: Record<Fit, number> = { slim: 3, regular: 7, relaxed: 12, oversized: 18 };
export const SHOULDER_EASE: Record<Fit, number> = { slim: 0.5, regular: 3, relaxed: 7, oversized: 12 };
export const ARM_EASE: Record<Fit, number> = { slim: 4, regular: 8, relaxed: 12, oversized: 16 };

export const easeGroup = (c: Category): keyof typeof EASE =>
  c === "tshirt" ? "tee" : c === "shirt" ? "shirt" : c === "sweater" || c === "hoodie" ? "knit" : c === "jacket" ? "jacket" : c === "coat" ? "coat" : "dress";

export const sleevesOf = (item: Item) =>
  item.details.sleeves ?? (item.category === "tshirt" ? "short" : item.category === "dress" ? "none" : "long");

export interface ResolvedSize {
  label: string;
  row: SizeRow;
  measures: Required<Pick<GarmentMeasures, never>> & GarmentMeasures;
  /** measurements the shop did not publish and we derived */
  estimated: Set<GarmentKey>;
}

const mid = (r: [number, number]) => (r[0] + r[1]) / 2;

/**
 * Fills the gaps in a size row. Published garment measurements are never changed.
 * Body ranges become garment measurements by adding the usual room for the cut;
 * whatever is still missing follows from typical proportions. All of it is flagged.
 */
export function resolveSize(item: Item, row: SizeRow): ResolvedSize {
  const m: GarmentMeasures = { ...row.garment };
  const known = new Set(Object.keys(m) as GarmentKey[]);
  const kind = kindOf(item.category);
  const fit = item.fit.intended;
  const over = { slim: -1, regular: 0, relaxed: 1, oversized: 2 }[fit];
  // Only size charts written for bodies are shifted by "runs small/large" feedback.
  const runs = item.fit.runs * 3;
  const put = (k: GarmentKey, v: number) => { if (m[k] === undefined) m[k] = Math.round(v * 2) / 2; };
  const b = row.body ?? {};

  if (kind === "top" || kind === "dress") {
    const ease = EASE[easeGroup(item.category)][fit];
    if (b.chest) put("chest", mid(b.chest) + ease + runs);
    else if (m.chest === undefined && b.waist) put("chest", mid(b.waist) + 14 + ease + runs);
    if (m.chest === undefined) throw new Error(`${item.slug} ${row.label}: a ${item.category} needs a chest measurement (garment or body)`);
    const c = m.chest;
    const long = kind === "dress";
    if (b.waist) put("waist", mid(b.waist) + ease + (long ? 4 : 8) + runs);
    put("waist", long ? c - 8 : c - (fit === "slim" ? 5 : 1));
    if (long) { if (b.hips) put("hips", mid(b.hips) + ease + runs); put("hips", c + 6); }
    put("hem", long ? m.hips! + 24 : isRibbed(item) ? c * 0.86 : c);
    put("shoulder", c * 0.34 + 10 + over * 2.5);
    const height = b.height ? mid(b.height) : 176 + (c - 104) * 0.1;
    put("length", long ? 98 : item.category === "coat" ? 100 : height * 0.4 + (c - 104) * 0.08 + over);
    const s = sleevesOf(item);
    put("sleeve", s === "none" ? 0.1 : s === "short" ? 20 + over * 1.5 + (c - 104) * 0.05 : (b.armLength ? mid(b.armLength) + 2.5 : height * 0.355 + (c - 104) * 0.04) - over * 1.5);
    put("upperArm", c * 0.29 + 7.5 + over);
    put("cuff", s === "short" ? m.upperArm! - 2 : item.category === "coat" || item.category === "jacket" ? 29 : 22);
    if (b.neck) put("neck", mid(b.neck) + 2);
    put("neck", c * 0.24 + 14);
  } else if (kind === "bottom") {
    if (b.waist) put("waist", mid(b.waist) + 1 + runs * 0.6);
    if (b.hips) put("hips", mid(b.hips) + HIP_EASE[fit] + runs);
    if (m.waist === undefined && m.hips === undefined) throw new Error(`${item.slug} ${row.label}: ${item.category} need a waist or hip measurement`);
    put("waist", m.hips! - 19);
    put("hips", m.waist! + 18 + over * 4);
    put("thigh", m.hips! * 0.54 + 5 + over * 2);
    put("rise", 27 + over);
    const shorts = item.category === "shorts";
    put("inseam", shorts ? 18 : b.inseam ? mid(b.inseam) : 80);
    put("knee", shorts ? m.thigh! - 3 : m.thigh! * 0.7 + 1 + over * 2);
    put("legOpening", shorts ? m.thigh! - 2 : m.knee! * 0.86 + over);
  } else {
    if (b.waist) put("waist", mid(b.waist) + 1 + runs * 0.6);
    if (b.hips) put("hips", mid(b.hips) + HIP_EASE[fit] + runs);
    if (m.waist === undefined && m.hips === undefined) throw new Error(`${item.slug} ${row.label}: a skirt needs a waist or hip measurement`);
    put("waist", m.hips! - 24);
    put("hips", m.waist! + 24);
    put("length", 60);
    put("hem", m.hips! + 16 + over * 12);
  }
  return { label: row.label, row, measures: m, estimated: new Set(KEYS[kind].filter((k) => !known.has(k))) };
}

/** Ribbed hems grip and stretch, so their flat width says little about fit. */
export const isRibbed = (item: Item) => item.details.ribbedHem ?? (item.category === "hoodie" || item.category === "sweater");
