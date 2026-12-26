import type { Fit, GarmentKey, Item, Measurements } from "../data/schema";
import { ARM_EASE, EASE, HIP_EASE, SHOULDER_EASE, THIGH_EASE, easeGroup, isRibbed, kindOf, resolveSize, sleevesOf, type ResolvedSize } from "./garment";

/** The body as the fit engine sees it, in cm. */
export interface FitBody {
  measurements: Measurements;
  upperArm: number;
  /** base of the neck at the shoulder down to the crotch, vertical */
  torso: number;
  /** natural waist down to the crotch, vertical */
  waistToCrotch: number;
  /** neck base down to the middle of the knee */
  neckToKnee: number;
  waistToKnee: number;
  /** trunk girth by height above the crotch, ascending */
  trunk: [height: number, girth: number][];
}

export const VERDICTS = ["too-tight", "snug", "good", "relaxed", "too-loose"] as const;
export type Verdict = (typeof VERDICTS)[number];
export type ZoneId = "neck" | "shoulder" | "chest" | "waist" | "hips" | "upperArm" | "sleeve" | "length" | "thigh" | "inseam";

export interface Zone {
  id: ZoneId;
  name: string;
  kind: "girth" | "length";
  body: number;
  garment: number;
  /** garment minus body, cm */
  diff: number;
  /** the diff that would be ideal here */
  ideal: number;
  /** -2 … +2, continuous; sign as in the verdict order */
  level: number;
  verdict: Verdict;
  /** the verdict in words that suit the zone: "too short" rather than "too tight" */
  label: string;
  estimated: boolean;
  weight: number;
}
export interface SizeFit {
  label: string;
  zones: Zone[];
  /** 0 = ideal, higher is worse */
  score: number;
  /** nothing is outright too tight or too short to wear */
  wearable: boolean;
  estimated: GarmentKey[];
  measures: ResolvedSize["measures"];
}
export type Confidence = "high" | "medium" | "low";
export interface FitReport {
  sizes: SizeFit[];
  recommended: string;
  runnerUp: string | null;
  confidence: Confidence;
  confidenceReasons: string[];
  /** most important first */
  reasons: string[];
}

const GIRTH_WORDS: Record<Verdict, string> = { "too-tight": "too tight", snug: "snug", good: "good", relaxed: "relaxed", "too-loose": "too loose" };
const LENGTH_WORDS: Record<Verdict, string> = { "too-tight": "too short", snug: "a little short", good: "good", relaxed: "a little long", "too-loose": "too long" };

/** The ideal room is halfway between what the designer intended and what the wearer likes. */
const mixFit = (t: Record<Fit, number>, intended: Fit, pref: Fit) => (t[intended] + t[pref]) / 2;
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Trunk girth at a height above the crotch, interpolated. */
export function girthAt(body: FitBody, h: number): number {
  const t = body.trunk;
  if (h <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (h <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (h - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
  return t[t.length - 1][1];
}

/** How far the waistband of trousers with this front rise sits above the crotch. */
export const waistbandHeight = (rise: number) => rise - 3.3;

interface Scale {
  /** ideal difference */
  ideal: number;
  /** half width of "good" */
  good: number;
  /** width of the snug / relaxed band beyond good */
  next: number;
  /** below this it is too tight whatever the style, e.g. no room to move */
  floor?: number;
}

function grade(diff: number, s: Scale): { level: number; raw: number; verdict: Verdict } {
  const d = diff - s.ideal;
  const a = Math.abs(d);
  // level 0…0.5 good, 0.5…1.5 snug/relaxed, beyond that too tight/loose
  let level = (a <= s.good ? (0.5 * a) / s.good : a <= s.good + s.next ? 0.5 + (a - s.good) / s.next : 1.5 + (a - s.good - s.next) / (s.next * 1.5)) * Math.sign(d);
  if (s.floor !== undefined) {
    if (diff < s.floor) level = Math.min(level, -1.5 - (s.floor - diff) / 4);
    else if (level < -1.5) level = -1.49; // tighter than the style intends, but still wearable
  }
  const raw = level;
  level = Math.max(-2.5, Math.min(2.5, level));
  const verdict: Verdict = level < -1.5 ? "too-tight" : level < -0.5 ? "snug" : level <= 0.5 ? "good" : level <= 1.5 ? "relaxed" : "too-loose";
  return { level, raw, verdict };
}

function fitSize(item: Item, size: ResolvedSize, body: FitBody, pref: Fit): SizeFit {
  const g = size.measures;
  const b = body.measurements;
  const intended = item.fit.intended;
  const kind = kindOf(item.category);
  // About a third of the lab stretch is comfortable to wear stretched all day.
  const give = (item.fabric.stretchPct / 100) * 0.35;
  const zones: Zone[] = [];
  /** uncapped levels, so that far too small still ranks below a bit too small */
  const raws: number[] = [];
  const add = (id: ZoneId, name: string, zk: Zone["kind"], bodyCm: number | undefined, garmentCm: number | undefined, scale: Scale, weight: number, from: GarmentKey[]) => {
    if (bodyCm === undefined || garmentCm === undefined) return;
    const diff = garmentCm - bodyCm;
    const { level, raw, verdict } = grade(diff, scale);
    raws.push(raw);
    zones.push({
      id, name, kind: zk, body: r1(bodyCm), garment: r1(garmentCm), diff: r1(diff), ideal: r1(scale.ideal), level, verdict,
      label: (zk === "girth" ? GIRTH_WORDS : LENGTH_WORDS)[verdict],
      estimated: from.some((k) => size.estimated.has(k)), weight,
    });
  };
  /** least room needed to move, less what the fabric gives */
  const floor = (min: number, girth: number) => min - girth * give;

  if (kind === "top" || kind === "dress") {
    const outer = item.category === "jacket" || item.category === "coat";
    const knit = item.fabric.stretchPct >= 12;
    const ease = mixFit(EASE[easeGroup(item.category)], intended, pref);
    const minChest = outer ? 6 : knit ? 1 : 4;
    const armhole = mixFit(ARM_EASE, intended, pref) + (outer ? 4 : 0);
    if (item.details.neckline === "collar" || item.category === "shirt")
      add("neck", "Collar", "girth", b.neck, g.neck, { ideal: 2, good: 1, next: 1.5, floor: 0.3 }, 0.8, ["neck"]);
    add("shoulder", "Shoulders", "girth", b.shoulderWidth, g.shoulder, { ideal: mixFit(SHOULDER_EASE, intended, pref) + (outer ? 1 : easeGroup(item.category) === "knit" ? 2.5 : 0), good: 2.3, next: 3.2, floor: knit ? -4 : -2 }, 1.1, ["shoulder"]);
    add("chest", "Chest", "girth", b.chest, g.chest, { ideal: ease, good: 3.5, next: 6, floor: floor(minChest, b.chest) }, 2, ["chest"]);
    if (kind === "dress") {
      add("waist", "Waist", "girth", b.waist, g.waist, { ideal: ease + 2, good: 4, next: 7, floor: floor(knit ? 0 : 2, b.waist) }, 1.4, ["waist"]);
      if (g.length! > body.torso - 12) add("hips", "Hips", "girth", b.hips, g.hips, { ideal: ease + 2, good: 4, next: 8, floor: floor(knit ? 0 : 3, b.hips) }, 1.4, ["hips"]);
    } else {
      add("waist", "Waist", "girth", b.waist, g.waist, { ideal: ease + Math.max(4, (b.chest - b.waist) * 0.75), good: 6, next: 9, floor: floor(minChest, b.waist) }, 0.6, ["waist"]);
      // Only counts when the hem actually reaches the hips.
      if (g.length! > body.torso - 8 && !isRibbed(item)) add("hips", "Hips", "girth", b.hips, g.hem, { ideal: Math.max(3, ease - 3), good: 4.5, next: 8, floor: floor(knit ? 0 : 2, b.hips) }, 0.9, ["hem"]);
    }
    const sleeves = sleevesOf(item);
    if (sleeves !== "none") add("upperArm", "Upper arm", "girth", body.upperArm, g.upperArm, { ideal: armhole, good: 3, next: 5, floor: floor(outer ? 4 : 2, body.upperArm) }, 0.6, ["upperArm"]);
    if (sleeves === "long" && b.armLength !== undefined && g.sleeve !== undefined) {
      // A dropped shoulder seam already covers part of the arm.
      const drop = b.shoulderWidth !== undefined && g.shoulder !== undefined ? (g.shoulder - b.shoulderWidth) / 2 : 0;
      add("sleeve", "Sleeves", "length", b.armLength, g.sleeve + drop, { ideal: outer ? 3 : 2, good: 2, next: 3 }, 1, ["sleeve", "shoulder"]);
    }
    if (kind === "top" && item.category !== "coat") {
      const goal = { tshirt: 1, shirt: 5, sweater: -1, hoodie: 0, jacket: -1 }[item.category as "tshirt"] ?? 0;
      add("length", "Body length", "length", body.torso, g.length, { ideal: goal + (pref === "oversized" ? 2 : 0), good: 4, next: 5 }, 0.8, ["length"]);
    }
  } else if (kind === "bottom") {
    const sit = waistbandHeight(g.rise!);
    const waistHere = girthAt(body, Math.min(sit, body.waistToCrotch));
    add("waist", "Waistband", "girth", waistHere, g.waist, { ideal: 1, good: 2, next: 3.5, floor: floor(-1, waistHere) }, 2, ["waist"]);
    add("hips", "Hips", "girth", b.hips, g.hips, { ideal: mixFit(HIP_EASE, intended, pref), good: 3, next: 5, floor: floor(1, b.hips) }, 1.7, ["hips"]);
    add("thigh", "Thighs", "girth", b.thigh, g.thigh, { ideal: mixFit(THIGH_EASE, intended, pref), good: 3, next: 5, floor: floor(1, b.thigh ?? 0) }, 1.2, ["thigh"]);
    if (item.category !== "shorts") add("inseam", "Leg length", "length", b.inseam, g.inseam, { ideal: 0, good: 2.5, next: 3.5 }, 1, ["inseam"]);
  } else {
    add("waist", "Waistband", "girth", b.waist, g.waist, { ideal: 1.5, good: 2, next: 3.5, floor: floor(-1, b.waist) }, 2, ["waist"]);
    add("hips", "Hips", "girth", b.hips, g.hips, { ideal: mixFit(HIP_EASE, intended, pref), good: 3.5, next: 7, floor: floor(1, b.hips) }, 1.7, ["hips"]);
  }

  let total = 0;
  let w = 0;
  for (const [i, z] of zones.entries()) {
    const k = z.weight * (z.estimated ? 0.6 : 1);
    const l = Math.abs(raws[i]);
    // Too tight is worse than too loose: it cannot be worn.
    total += k * l * l * (z.level < -1.5 && z.kind === "girth" ? 2.2 : z.level < 0 ? 1.15 : 1);
    w += k;
  }
  return {
    label: size.label,
    zones,
    score: w ? total / w : Infinity,
    wearable: !zones.some((z) => z.verdict === "too-tight" && z.kind === "girth" && z.weight >= 1),
    estimated: [...size.estimated],
    measures: g,
  };
}

const cmText = (x: number) => `${Math.abs(x).toFixed(Math.abs(x) % 1 < 0.05 || Math.abs(x) % 1 > 0.95 ? 0 : 1)} cm`;

function describe(z: Zone): string {
  const est = z.estimated ? " (estimated)" : "";
  if (z.kind === "length") {
    const what = z.id === "sleeve" ? "Sleeves" : z.id === "inseam" ? "Legs" : "Body length";
    const verb = z.id === "length" ? "is" : "are";
    if (z.verdict === "good") return `${what} ${verb} the right length${est}.`;
    return `${what} ${verb} ${z.label}: ${cmText(z.diff - z.ideal)} ${z.diff > z.ideal ? "more" : "less"} than ideal${est}.`;
  }
  const plural = /s$/.test(z.name) && z.id !== "hips" ? "are" : z.id === "hips" ? "are" : "is";
  if (z.id === "shoulder") return z.diff >= 0 ? `Shoulders are ${z.label}: seams sit ${cmText(z.diff / 2)} past your shoulder tip on each side${est}.` : `Shoulders are ${z.label}: seams sit ${cmText(z.diff / 2)} inside your shoulder tip on each side${est}.`;
  const room = z.diff >= 0 ? `${cmText(z.diff)} of room` : `${cmText(z.diff)} smaller than you`;
  return `${z.name} ${plural} ${z.label}: ${room}${est}.`;
}

export const zoneSentence = describe;

/** Size chart + body → verdict per zone, recommended size, confidence and reasons. Pure and deterministic. */
export function fitItem(item: Item, body: FitBody, pref: Fit): FitReport {
  const sizes = item.sizeChart.sizes.map((row) => fitSize(item, resolveSize(item, row), body, pref));
  const ranked = [...sizes].sort((a, b) => Number(b.wearable) - Number(a.wearable) || a.score - b.score);
  const best = ranked[0];
  const second = ranked[1] ?? null;

  const byImportance = [...best.zones].sort((a, b) => b.weight * (0.6 + Math.abs(b.level)) - a.weight * (0.6 + Math.abs(a.level)));
  const reasons = byImportance.map(describe);

  const why: string[] = [];
  let points = 0;
  const weight = best.zones.reduce((s, z) => s + z.weight, 0);
  const measured = weight ? best.zones.reduce((s, z) => s + (z.estimated ? 0 : z.weight), 0) / weight : 0;
  if (measured >= 0.75) { points += 2; why.push("The shop publishes the garment's own measurements."); }
  else if (measured >= 0.35) { points += 1; why.push("Some garment measurements are published, the rest are estimated."); }
  else why.push("The shop only says which body each size is for, so the garment measurements are estimated.");
  if (!best.wearable) { points -= 2; why.push("No size in the chart really fits this body."); }
  else if (second && second.wearable && second.score - best.score < 0.12) { why.push(`${second.label} fits almost as well.`); }
  else points += 1;
  if (item.fit.runs !== 0) why.push(`Reviews say it runs ${item.fit.runs < 0 ? "small" : "large"}${measured >= 0.75 ? ", but the published measurements decide here" : ", which is taken into account"}.`);
  if (best.score > 1.6) { points -= 1; why.push("Even the best size is off in several places."); }
  const confidence: Confidence = points >= 3 ? "high" : points >= 1 ? "medium" : "low";

  return { sizes, recommended: best.label, runnerUp: second && second.wearable ? second.label : null, confidence, confidenceReasons: why, reasons };
}

/** One line for cards and thumbnails. */
export function summarise(report: FitReport): string {
  const best = report.sizes.find((s) => s.label === report.recommended)!;
  const off = best.zones.filter((z) => z.verdict !== "good").sort((a, b) => b.weight * Math.abs(b.level) - a.weight * Math.abs(a.level));
  if (off.length === 0) return "Good fit all over";
  const list = off.slice(0, 2).map((z) => `${z.label} ${z.kind === "length" ? (z.id === "sleeve" ? "in the sleeves" : z.id === "inseam" ? "in the leg" : "in the body") : z.id === "shoulder" ? "at the shoulders" : z.id === "neck" ? "at the collar" : z.id === "waist" ? "at the waist" : z.id === "hips" ? "at the hips" : z.id === "thigh" ? "at the thighs" : z.id === "upperArm" ? "at the upper arm" : "at the chest"}`);
  const s = list.join(", ");
  return s[0].toUpperCase() + s.slice(1);
}
