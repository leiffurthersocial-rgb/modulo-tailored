import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { cache } from "react";
import type { AccuracyRow } from "../body/fit";
import type { BodyMeasurements, Landmarks } from "../body/measure";
import { fitItem, type FitBody, type FitReport } from "../fit/engine";
import { fitBodyFrom } from "../fit/body";
import type { GarmentMeta } from "../garment/assemble";
import { loadItems, loadProfile } from "./load";
import { preferenceFor, type Item } from "./schema";

export const getProfile = cache(loadProfile);
export const getItems = cache(loadItems);

export interface BodyInfo {
  report: AccuracyRow[];
  measured: BodyMeasurements;
  landmarks: Landmarks;
  trunk: [number, number][];
}
export const getBody = cache((): BodyInfo => {
  const p = "public/generated/body.json";
  if (!existsSync(p)) throw new Error("public/generated is missing, run: npm run build:3d");
  return JSON.parse(readFileSync(p, "utf8"));
});

export const getFitBody = cache((): FitBody => {
  const b = getBody();
  return fitBodyFrom(getProfile().profile, b.measured, b.landmarks, b.trunk);
});
export const getReport = cache((item: Item): FitReport => fitItem(item, getFitBody(), preferenceFor(getProfile().profile, item.category)));

/** Bounds, size labels and pattern outlines written by build:3d. */
export const getShape = cache((slug: string): Pick<GarmentMeta, "bounds" | "nest" | "sizes"> => JSON.parse(readFileSync(`public/generated/items/${slug}.json`, "utf8")));

/** The rendered thumbnail, if `npm run shots` has made one. */
export const getThumb = (slug: string): string | null => {
  const p = `items/${slug}/render.webp`;
  return existsSync(`public/${p}`) ? `/${p}` : null;
};
