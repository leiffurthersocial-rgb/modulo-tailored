import { z } from "zod";

export const CATEGORIES = ["tshirt", "shirt", "sweater", "hoodie", "jacket", "coat", "trousers", "jeans", "shorts", "dress", "skirt"] as const;
export type Category = (typeof CATEGORIES)[number];
export const FITS = ["slim", "regular", "relaxed", "oversized"] as const;
export type Fit = (typeof FITS)[number];

const cm = z.number().positive().max(260);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");

/* ── Profile ─────────────────────────────────────────────── */

export const measurementsSchema = z.strictObject({
  height: cm.min(120).max(230),
  weight: z.number().min(30).max(250).optional(),
  neck: cm.optional(),
  shoulderWidth: cm.optional(),
  chest: cm,
  waist: cm,
  hips: cm,
  armLength: cm.optional(),
  upperArm: cm.optional(),
  inseam: cm.optional(),
  thigh: cm.optional(),
  calf: cm.optional(),
  shoeSizeEU: z.number().min(30).max(55).optional(),
});
export type Measurements = z.infer<typeof measurementsSchema>;

export const profileSchema = z.strictObject({
  /** true while the numbers are placeholders; the site shows a notice */
  isExample: z.boolean(),
  updated: isoDate,
  /** starting shape of the avatar before your measurements are applied */
  baseShape: z.enum(["female", "male", "neutral"]),
  measurements: measurementsSchema,
  fitPreference: z.strictObject({
    tops: z.enum(FITS),
    outerwear: z.enum(FITS),
    trousers: z.enum(FITS),
    dresses: z.enum(FITS),
  }),
  /** older measurements, newest first */
  history: z.array(z.strictObject({ date: isoDate, measurements: measurementsSchema.partial(), note: z.string().optional() })),
});
export type Profile = z.infer<typeof profileSchema>;

export const preferenceFor = (profile: Profile, c: Category): Fit =>
  c === "jacket" || c === "coat" ? profile.fitPreference.outerwear
  : c === "trousers" || c === "jeans" || c === "shorts" ? profile.fitPreference.trousers
  : c === "dress" || c === "skirt" ? profile.fitPreference.dresses
  : profile.fitPreference.tops;

/* ── Items ───────────────────────────────────────────────── */

/**
 * Garment measurements in cm. Circumferences are the full way round: double any
 * "flat" or "half" width before entering it.
 */
export const GARMENT_KEYS = [
  "chest", "waist", "hips", "hem", "shoulder", "length", "sleeve", "upperArm", "cuff", "neck",
  "rise", "inseam", "thigh", "knee", "legOpening",
] as const;
export type GarmentKey = (typeof GARMENT_KEYS)[number];
export type GarmentMeasures = Partial<Record<GarmentKey, number>>;

/** Body ranges a shop says a size is made for. */
export const BODY_KEYS = ["height", "chest", "waist", "hips", "neck", "inseam", "armLength"] as const;
export type BodyKey = (typeof BODY_KEYS)[number];

const range = z.tuple([cm, cm]).refine(([a, b]) => a <= b, "range must be [min, max]");

const sizeSchema = z
  .strictObject({
    label: z.string().min(1).max(12),
    garment: z.partialRecord(z.enum(GARMENT_KEYS), cm).optional(),
    body: z.partialRecord(z.enum(BODY_KEYS), range).optional(),
  })
  .refine((s) => s.garment || s.body, "a size needs garment and/or body measurements");
export type SizeRow = z.infer<typeof sizeSchema>;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const FABRICS = ["jersey", "heavy-jersey", "rib-knit", "wool-knit", "fleece", "poplin", "oxford", "linen", "twill", "denim", "wool", "nylon", "leather", "satin", "viscose"] as const;
export type Fabric = (typeof FABRICS)[number];

export const itemSchema = z
  .strictObject({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    name: z.string().min(1),
    brand: z.string().min(1),
    category: z.enum(CATEGORIES),
    /** null for reference garments that are not a real product */
    url: z.url().nullable(),
    price: z.strictObject({ amount: z.number().nonnegative(), currency: z.string().length(3) }).nullable(),
    added: isoDate,
    isDemo: z.boolean().default(false),
    color: z.strictObject({ name: z.string(), hex, secondary: hex.optional() }),
    otherColors: z.array(z.strictObject({ name: z.string(), hex })).default([]),
    pattern: z
      .strictObject({
        kind: z.enum(["solid", "stripes", "vertical-stripes", "check", "image"]),
        /** one repeat of the stripe, check or image, in cm on the real garment */
        scaleCm: z.number().positive().default(2),
        /** only for kind "image": a square swatch cut from a product photo, /items/<slug>/swatch.webp */
        src: z.string().startsWith("/items/").optional(),
      })
      .refine((p) => (p.kind === "image") === !!p.src, 'pattern "image" needs src, the others must not have one')
      .default({ kind: "solid", scaleCm: 2 }),
    /** paths under /items/<slug>/ or full https URLs */
    images: z.array(z.strictObject({ src: z.string(), alt: z.string() })).default([]),
    fabric: z.strictObject({
      kind: z.enum(FABRICS),
      composition: z.string(),
      /** usable widthways stretch in %, 0 for rigid woven cloth */
      stretchPct: z.number().min(0).max(80),
    }),
    fit: z.strictObject({
      intended: z.enum(FITS),
      /** what the shop says about the fit, verbatim or summarised */
      description: z.string().default(""),
      /** -1 = reviews say it runs small, +1 = runs large */
      runs: z.number().min(-1).max(1).default(0),
    }),
    details: z
      .strictObject({
        neckline: z.enum(["crew", "v", "collar", "stand", "hood", "scoop"]).optional(),
        sleeves: z.enum(["none", "short", "long"]).optional(),
        closure: z.enum(["none", "buttons", "zip"]).optional(),
        ribbedHem: z.boolean().optional(),
        pockets: z.enum(["none", "chest", "patch", "jeans", "kangaroo", "slant"]).optional(),
      })
      .default({}),
    model: z.strictObject({ heightCm: cm, sizeWorn: z.string() }).nullable().default(null),
    sizeChart: z.strictObject({
      /** where the numbers come from, in plain words */
      source: z.string().min(1),
      sourceUrl: z.url().nullable(),
      sizes: z.array(sizeSchema).min(1),
    }),
    /** Every number that was not published by the shop must be listed here. */
    estimates: z.array(z.strictObject({ field: z.string().min(1), reason: z.string().min(1) })),
  })
  .superRefine((item, ctx) => {
    const labels = item.sizeChart.sizes.map((s) => s.label);
    if (new Set(labels).size !== labels.length) ctx.addIssue({ code: "custom", path: ["sizeChart", "sizes"], message: "duplicate size labels" });
    if (!item.isDemo && !item.url) ctx.addIssue({ code: "custom", path: ["url"], message: "real products need a shop link" });
  });
export type Item = z.infer<typeof itemSchema>;
