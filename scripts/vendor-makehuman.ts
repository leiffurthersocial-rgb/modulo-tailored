/**
 * One-off: packs the CC0 MakeHuman base mesh, morph targets and skin weights into
 * vendor/makehuman/model.{json,bin}. Only needed to change which targets are vendored.
 *
 *   git clone --depth 1 https://github.com/makehumancommunity/makehuman
 *   npx tsx scripts/vendor-makehuman.ts <clone>/makehuman/data
 *
 * Only data files are read (CC0 1.0). No MakeHuman program code (AGPL) is used.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const src = process.argv[2];
if (!src) throw new Error("usage: vendor-makehuman.ts <path to makehuman/data>");
const out = new URL("../vendor/makehuman/", import.meta.url).pathname;

const positions: number[] = [];
const groups: Record<string, number[][]> = {};
let group = "";
for (const line of readFileSync(join(src, "3dobjs/base.obj"), "utf8").split("\n")) {
  const p = line.trim().split(/\s+/);
  if (p[0] === "v") positions.push(+p[1], +p[2], +p[3]);
  else if (p[0] === "g") group = p[1];
  else if (p[0] === "f") (groups[group] ??= []).push(p.slice(1).map((t) => parseInt(t) - 1));
}
const nVerts = positions.length / 3;

const files: string[] = [];
for (const dir of ["macrodetails", "measure"])
  for (const f of readdirSync(join(src, "targets", dir)).sort())
    if (f.endsWith(".target")) files.push(join(src, "targets", dir, f));

// Skin weights, summed into the coarse regions we actually use.
const REGIONS = ["torso", "head", "clavicle", "upperArm", "lowerArm", "hand", "upperLeg", "lowerLeg", "foot"] as const;
const regionOf = (bone: string): (typeof REGIONS)[number] => {
  const b = bone.replace(/\.[LR]$/, "");
  if (/^(spine|breast|pelvis|root)/.test(b)) return "torso";
  if (b === "clavicle") return "clavicle";
  if (/^(shoulder01|upperarm)/.test(b)) return "upperArm";
  if (b.startsWith("lowerarm")) return "lowerArm";
  if (/^(wrist|finger|metacarpal)/.test(b)) return "hand";
  if (b.startsWith("upperleg")) return "upperLeg";
  if (b.startsWith("lowerleg")) return "lowerLeg";
  if (/^(foot|toe)/.test(b)) return "foot";
  return "head";
};
const weights = new Float32Array(nVerts * REGIONS.length);
const mhw = JSON.parse(readFileSync(join(src, "rigs/default_weights.mhw"), "utf8")).weights as Record<string, [number, number][]>;
for (const [bone, list] of Object.entries(mhw)) {
  const r = REGIONS.indexOf(regionOf(bone));
  for (const [v, w] of list) weights[v * REGIONS.length + r] += w;
}

const chunks: Buffer[] = [];
let offset = 0;
const push = (a: ArrayBufferView) => {
  const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  const at = offset;
  chunks.push(b, Buffer.alloc((4 - (b.length % 4)) % 4));
  offset += b.length + ((4 - (b.length % 4)) % 4);
  return at;
};

const DELTA_SCALE = 5000; // int16 steps per decimetre
const meta = {
  source: "https://github.com/makehumancommunity/makehuman (assets, CC0 1.0)",
  unit: "decimetre",
  nVerts,
  regions: REGIONS,
  positions: push(new Float32Array(positions)),
  weights: push(Uint8Array.from(weights, (w) => Math.round(Math.min(1, w) * 255))),
  deltaScale: DELTA_SCALE,
  faces: {} as Record<string, { offset: number; count: number }>,
  joints: {} as Record<string, number[]>,
  targets: {} as Record<string, { n: number; index: number; delta: number }>,
};
for (const [name, faces] of Object.entries(groups)) {
  if (name.startsWith("joint-")) meta.joints[name.slice(6)] = [...new Set(faces.flat())];
  else if (["body", "helper-tights", "helper-skirt", "helper-l-eye", "helper-r-eye"].includes(name)) {
    const quads = Uint16Array.from(faces.flatMap((f) => (f.length === 3 ? [...f, f[2]] : f)));
    meta.faces[name.replace("helper-", "")] = { offset: push(quads), count: faces.length };
  }
}
let peak = 0;
for (const f of files) {
  const idx: number[] = [];
  const d: number[] = [];
  for (const line of readFileSync(f, "utf8").split("\n")) {
    if (!line || line[0] === "#") continue;
    const p = line.trim().split(/\s+/).map(Number);
    if (p.length < 4) continue;
    const q = p.slice(1, 4).map((x) => Math.round(x * DELTA_SCALE));
    peak = Math.max(peak, ...q.map(Math.abs));
    if (q.some((x) => x !== 0)) { idx.push(p[0]); d.push(...q); }
  }
  meta.targets[basename(f, ".target")] = { n: idx.length, index: push(Uint16Array.from(idx)), delta: push(Int16Array.from(d)) };
}
if (peak > 32767) throw new Error(`delta overflow: ${peak}`);
writeFileSync(join(out, "model.bin"), Buffer.concat(chunks));
writeFileSync(join(out, "model.json"), JSON.stringify(meta));
const unweighted = Array.from({ length: nVerts }, (_, v) => v).filter((v) => weights.subarray(v * REGIONS.length, (v + 1) * REGIONS.length).every((w) => w < 0.01)).length;
console.log({ nVerts, targets: files.length, bytes: offset, peak, unweighted, faces: Object.fromEntries(Object.entries(meta.faces).map(([k, v]) => [k, v.count])) });
