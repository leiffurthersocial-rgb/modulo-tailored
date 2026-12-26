/** Prints the fit report: npm run fit -- <slug> [size]. Uses the body built by `npm run build:3d`. */
import { existsSync, readFileSync } from "node:fs";
import { loadItems, loadProfile } from "../src/lib/data/load";
import { preferenceFor } from "../src/lib/data/schema";
import { fitBodyFrom } from "../src/lib/fit/body";
import { fitItem, zoneSentence } from "../src/lib/fit/engine";

const [slug, size] = process.argv.slice(2);
const item = loadItems().find((i) => i.slug === slug);
if (!item) { console.error(`Usage: npm run fit -- <slug> [size]\nItems: ${loadItems().map((i) => i.slug).join(", ")}`); process.exit(1); }
if (!existsSync("public/generated/body.json")) { console.error("Run `npm run build:3d` first."); process.exit(1); }
const { profile, source } = loadProfile();
const b = JSON.parse(readFileSync("public/generated/body.json", "utf8"));
const report = fitItem(item, fitBodyFrom(profile, b.measured, b.landmarks, b.trunk), preferenceFor(profile, item.category));
const shown = report.sizes.find((s) => s.label === (size ?? report.recommended));
if (!shown) { console.error(`No size "${size}". Sizes: ${report.sizes.map((s) => s.label).join(", ")}`); process.exit(1); }

console.log(`${item.brand} ${item.name}, body from ${source}${profile.isExample ? " (EXAMPLE measurements)" : ""}`);
console.log(`Recommended: ${report.recommended}${report.runnerUp ? `, then ${report.runnerUp}` : ""}. Confidence ${report.confidence}: ${report.confidenceReasons.join(" ")}`);
console.log(`\nSize ${shown.label}, most important first:`);
for (const z of [...shown.zones].sort((x, y) => y.weight * (0.6 + Math.abs(y.level)) - x.weight * (0.6 + Math.abs(x.level)))) console.log(`  ${zoneSentence(z)}`);
console.log(`\nAll sizes (0 is ideal): ${report.sizes.map((s) => `${s.label} ${s.score.toFixed(2)}${s.wearable ? "" : " too tight"}`).join(", ")}`);
