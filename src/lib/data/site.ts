import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { cache } from "react";
import type { AccuracyRow } from "../body/fit";
import type { BodyMeasurements, Landmarks } from "../body/measure";
import { loadItems, loadProfile } from "./load";

export const getProfile = cache(loadProfile);
export const getItems = cache(loadItems);

export interface BodyInfo {
  report: AccuracyRow[];
  measured: BodyMeasurements;
  landmarks: Landmarks;
}
export const getBody = cache((): BodyInfo => {
  const p = "public/generated/body.json";
  if (!existsSync(p)) throw new Error("public/generated is missing, run: npm run build:3d");
  return JSON.parse(readFileSync(p, "utf8"));
});
