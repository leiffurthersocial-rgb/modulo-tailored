import type { Verdict } from "./engine";

/** Diverging and safe for red-green colour blindness: red is tight, blue is loose, pale is right. */
export const HEAT: Record<Verdict, string> = {
  "too-tight": "#b3202a",
  snug: "#ee8f69",
  good: "#f4f1e4",
  relaxed: "#7fb0dc",
  "too-loose": "#22479b",
};
export const HEAT_NAMES: Record<Verdict, string> = { "too-tight": "Too tight", snug: "Snug", good: "Good", relaxed: "Relaxed", "too-loose": "Too loose" };
