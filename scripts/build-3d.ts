/**
 * Builds everything the viewer loads into public/generated/: the body from the
 * profile, then every size of every item draped on that body.
 *
 *   npm run build:3d                 all items, unchanged ones come from the cache
 *   npm run build:3d -- <slug> ...   only these items
 *
 * The cache sits in .next/cache, which Vercel keeps between deployments.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildAvatar } from "../src/lib/body/avatar";
import { loadItems, loadProfile } from "../src/lib/data/load";
import type { Item } from "../src/lib/data/schema";
import { assembleGarment } from "../src/lib/garment/assemble";
import { bodyShape, type BodyShape } from "../src/lib/garment/bodyshape";
import { pack, quantize } from "../src/lib/pack";

const OUT = "public/generated";
const CACHE = ".next/cache/modulo-3d";
mkdirSync(join(OUT, "items"), { recursive: true });
mkdirSync(CACHE, { recursive: true });

const only = process.argv.slice(2);
const seconds = (t: number) => `${((performance.now() - t) / 1000).toFixed(1)} s`;
const hash = (...parts: (string | Buffer)[]) => parts.reduce((h, p) => h.update(p), createHash("sha256")).digest("hex").slice(0, 20);
const source = (dir: string): string => readdirSync(dir).sort().map((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? source(p) : readFileSync(p, "utf8"); }).join("\n");

const { profile, source: from } = loadProfile();
const code = hash(source("src/lib/body"), source("src/lib/garment"), readFileSync("src/lib/fit/garment.ts"), readFileSync("vendor/makehuman/model.bin"));
// Only what changes the shape counts: editing fit preferences must not rebuild the body.
const bodyKey = hash(code, JSON.stringify([profile.baseShape, profile.measurements]));

let shape: BodyShape | null = null;
function buildBody() {
  const t = performance.now();
  const a = buildAvatar(profile);
  shape = bodyShape(a);
  const L = a.landmarks;
  const trunk = Array.from({ length: Math.ceil(L.chestY - L.crotch[1]) + 1 }, (_, h) => [h, Math.round(shape!.trunk(L.crotch[1] + Math.max(h, 1)).girth * 10) / 10]);
  const { positions, triangles, baseLayer } = a.mesh;
  const files = {
    "body.bin": pack({ position: quantize(positions), index: positions.length / 3 < 65536 ? Uint16Array.from(triangles) : triangles, layer: baseLayer }),
    "body.json": JSON.stringify({ report: a.report, measured: a.measured, landmarks: L, trunk }),
  };
  console.log(`body from ${from} in ${seconds(t)}`);
  for (const r of a.report) console.log(`  ${r.key.padEnd(14)} ${r.target.toFixed(1).padStart(6)}  mesh ${r.actual.toFixed(1).padStart(6)}  ${r.diff >= 0 ? "+" : ""}${r.diff.toFixed(2)}`);
  return files;
}

function cached(key: string, names: string[], make: () => Record<string, Uint8Array | string>, target: (n: string) => string): boolean {
  const paths = names.map((n) => join(CACHE, `${key}-${n}`));
  const hit = paths.every((p) => existsSync(p));
  if (!hit) for (const [n, data] of Object.entries(make())) writeFileSync(join(CACHE, `${key}-${n}`), data);
  names.forEach((n, i) => writeFileSync(target(n), readFileSync(paths[i])));
  return hit;
}

cached(bodyKey, ["body.bin", "body.json"], buildBody, (n) => join(OUT, n));

const items = loadItems();
for (const slug of only) if (!items.some((i) => i.slug === slug)) throw new Error(`no item called "${slug}" in data/items`);
const shapeOf = (i: Item) => JSON.stringify([i.slug, i.category, i.fabric, i.fit.intended, i.fit.runs, i.details, i.sizeChart.sizes]);
let hits = 0;
for (const item of items.filter((i) => only.length === 0 || only.includes(i.slug))) {
  const t = performance.now();
  const hit = cached(hash(bodyKey, shapeOf(item)), ["g.bin", "g.json"], () => {
    if (!shape) buildBody();
    const { arrays, meta } = assembleGarment(item, shape!);
    return { "g.bin": pack(arrays, meta), "g.json": JSON.stringify({ bounds: meta.bounds, nest: meta.nest, sizes: meta.sizes }) };
  }, (n) => join(OUT, "items", item.slug + n.slice(1)));
  if (hit) hits++;
  else console.log(`${item.slug}: ${item.sizeChart.sizes.length} sizes in ${seconds(t)}`);
}
// Drop output of items that no longer exist.
for (const f of readdirSync(join(OUT, "items"))) if (!items.some((i) => f === `${i.slug}.bin` || f === `${i.slug}.json`)) rmSync(join(OUT, "items", f));
if (hits) console.log(`${hits} item(s) unchanged`);
