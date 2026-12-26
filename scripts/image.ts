/**
 * Product images for an item.
 *
 *   npm run image -- <slug> <url-or-file> [name]             save as public/items/<slug>/<name>.webp and print its main colour
 *   npm run image -- <slug> <url-or-file> --swatch x,y,size  cut a square (in % of the image width/height) for a printed fabric
 *   npm run image -- --color <url-or-file> ...               only print main colours, e.g. of colour chips
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const args = process.argv.slice(2);
// curl rather than fetch: it honours the proxy settings of cloud sessions
function load(src: string): Buffer {
  if (!/^https?:/.test(src)) return readFileSync(src);
  try { return execFileSync("curl", ["-fsSL", "--max-time", "40", "-A", "Mozilla/5.0", src], { maxBuffer: 64 << 20, stdio: "pipe" }); }
  catch (e) {
    console.error(`Could not download ${src}\n${(e as { stderr?: Buffer }).stderr ?? e}Is ${new URL(src).hostname} allowed in this environment's network settings?`);
    process.exit(1);
  }
}

/** Most common colour near the middle, ignoring a plain background. */
async function mainColor(img: Buffer): Promise<string> {
  const N = 120;
  const { data } = await sharp(img).flatten({ background: "#ffffff" }).resize(N, N, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x: number, y: number) => [0, 1, 2].map((k) => data[(x + y * N) * 3 + k]);
  const corner = [px(2, 2), px(N - 3, 2)].map((c) => c.join()).every((c, _, a) => c.split(",").every((v, k) => Math.abs(+v - +a[0].split(",")[k]) < 12)) ? px(2, 2) : null;
  const bins = new Map<string, { n: number; sum: number[] }>();
  for (let y = 24; y < 96; y++) for (let x = 30; x < 90; x++) {
    const p = px(x, y);
    if (corner && p.every((v, k) => Math.abs(v - corner[k]) < 8)) continue;
    const key = p.map((v) => v >> 4).join();
    const b = bins.get(key) ?? { n: 0, sum: [0, 0, 0] };
    b.n++;
    p.forEach((v, k) => { b.sum[k] += v; });
    bins.set(key, b);
  }
  const top = [...bins.values()].sort((a, b) => b.n - a.n)[0] ?? { n: 1, sum: px(60, 60) };
  return `#${top.sum.map((v) => Math.round(v / top.n).toString(16).padStart(2, "0")).join("")}`;
}

if (args[0] === "--color") {
  for (const src of args.slice(1)) console.log(await mainColor(load(src)), src);
} else {
  const [slug, src] = args;
  if (!src || !/^[a-z0-9-]+$/.test(slug)) { console.error("Usage: npm run image -- <slug> <url-or-file> [name] | --swatch x,y,size"); process.exit(1); }
  const dir = join("public/items", slug);
  mkdirSync(dir, { recursive: true });
  const img = load(src);
  const k = args.indexOf("--swatch");
  if (k > 0) {
    const [x, y, s] = args[k + 1].split(",").map(Number);
    const { width, height } = await sharp(img).metadata();
    const side = Math.round((width! * s) / 100);
    await sharp(img).extract({ left: Math.round((width! * x) / 100), top: Math.round((height! * y) / 100), width: side, height: side }).resize(512, 512).webp({ quality: 88 }).toFile(join(dir, "swatch.webp"));
    console.log(`/items/${slug}/swatch.webp`);
  } else {
    const name = (args[2] ?? "photo").replace(/[^a-z0-9-]/gi, "");
    if (name === "render") { console.error('"render" is reserved for the thumbnail made by npm run shots'); process.exit(1); }
    await sharp(img).resize({ width: 1000, withoutEnlargement: true }).webp({ quality: 78 }).toFile(join(dir, `${name}.webp`));
    console.log(`/items/${slug}/${name}.webp  main colour ${await mainColor(img)}`);
  }
}
