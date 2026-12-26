/** Builds everything the viewer loads into public/generated/. */
import { mkdirSync, writeFileSync } from "node:fs";
import { buildAvatar } from "../src/lib/body/avatar";
import { loadProfile } from "../src/lib/data/load";
import { pack, quantize } from "../src/lib/pack";

const out = "public/generated";
mkdirSync(out, { recursive: true });
const { profile, source } = loadProfile();
const t = performance.now();
const a = buildAvatar(profile);
const { positions, triangles, baseLayer } = a.mesh;
writeFileSync(`${out}/body.bin`, pack({ position: quantize(positions), index: triangles.length && positions.length / 3 < 65536 ? Uint16Array.from(triangles) : triangles, layer: baseLayer }));
writeFileSync(`${out}/body.json`, JSON.stringify({ report: a.report, measured: a.measured, landmarks: a.landmarks }));
console.log(`body from ${source} in ${((performance.now() - t) / 1000).toFixed(1)} s`);
for (const r of a.report) console.log(`  ${r.key.padEnd(14)} ${r.target.toFixed(1).padStart(6)}  mesh ${r.actual.toFixed(1).padStart(6)}  ${r.diff >= 0 ? "+" : ""}${r.diff.toFixed(2)}`);
