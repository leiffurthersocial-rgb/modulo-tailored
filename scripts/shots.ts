/**
 * Photographs an item in headless Chromium.
 *
 *   npm run shots -- <slug> [size]    front, side, back, heatmap and share card
 *   npm run shots -- --thumbs         only refresh the closet thumbnails of all items
 *
 * Images go to screenshots/<slug>/<size>-*.png. In your recommended size the closet
 * thumbnail (public/items/<slug>/render.webp) is refreshed as well.
 */
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize, resolve } from "node:path";
import sharp from "sharp";
import { loadItems } from "../src/lib/data/load";
import type { Item } from "../src/lib/data/schema";

const NOTE = "Approximation – real fit depends on cut, fabric and posture.";
const args = process.argv.slice(2);
const thumbsOnly = args.includes("--thumbs");
const [slug, wanted] = args.filter((a) => !a.startsWith("--"));
const all = loadItems();
const items = thumbsOnly ? (slug ? all.filter((i) => i.slug === slug) : all) : all.filter((i) => i.slug === slug);
if (items.length === 0) fail(`Usage: npm run shots -- <slug> [size]\nItems: ${all.map((i) => i.slug).join(", ")}`);
if (wanted && !items[0].sizeChart.sizes.some((s) => s.label === wanted)) fail(`${slug} has no size "${wanted}". Sizes: ${items[0].sizeChart.sizes.map((s) => s.label).join(", ")}`);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/* 1. An up-to-date build. */
const newest = (path: string): number =>
  !existsSync(path) || path.endsWith("render.webp") ? 0 : statSync(path).isDirectory() ? Math.max(0, ...readdirSync(path).map((f) => newest(join(path, f)))) : statSync(path).mtimeMs;
const built = existsSync("out/index.html") ? statSync("out/index.html").mtimeMs : 0;
if (Math.max(...["src", "data", "public/items", "package.json", "next.config.ts"].map(newest)) > built || process.env.PROFILE_JSON) {
  console.log("building the site …");
  try { execSync("npm run build", { stdio: "pipe" }); }
  catch (e) { const x = e as { stdout: Buffer; stderr: Buffer }; fail(`${x.stdout}\n${x.stderr}`); }
}

/* 2. A small static server for out/. */
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2" };
const root = resolve("out");
const server = createServer((req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname)));
  const file = [`${path.replace(/\/$/, "")}.html`, path, join(path, "index.html")].find((f) => f.startsWith(root) && existsSync(f) && statSync(f).isFile());
  res.writeHead(file ? 200 : 404, { "content-type": (file && TYPES[extname(file)]) || "application/octet-stream" });
  res.end(file ? readFileSync(file) : "");
});
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

/* 3. Chromium: the project's Playwright if there is one, else the machine's. */
interface PwPage {
  goto(u: string): Promise<unknown>;
  waitForSelector(s: string, o?: object): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<T, A>(f: (a: A) => T, a: A): Promise<T>;
  addStyleTag(o: { content: string }): Promise<unknown>;
  screenshot(o?: object): Promise<Buffer>;
  close(): Promise<void>;
  on(e: "pageerror", f: (e: Error) => void): void;
}
interface PwBrowser { newPage(o: object): Promise<PwPage>; close(): Promise<void> }
function playwright(): { chromium: { launch(o: object): Promise<PwBrowser> } } {
  const from = [import.meta.url];
  try { from.push(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "x.js")); } catch { /* no npm on the path */ }
  for (const f of from) try { return createRequire(f)("playwright"); } catch { /* try the next place */ }
  return fail("Playwright is missing. Run: npm install --no-save playwright && npx playwright install chromium");
}
const { chromium } = playwright();
const software = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const system = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({ args: software }).catch((e) => {
  if (existsSync(system)) return chromium.launch({ args: software, executablePath: system });
  throw e;
});

/** Lets the 3D view fill the window, without its buttons. */
const FILL = "[data-studio]{position:fixed!important;inset:0;width:100vw!important;height:100vh!important;min-height:0!important;z-index:90;background:#dfe4e6}[data-chrome]{display:none!important}";

async function open(url: string, width: number, height: number, css?: string): Promise<PwPage> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  page.on("pageerror", (e) => console.error(`page error: ${e.message}`));
  await page.goto(base + url);
  if (css) await page.addStyleTag({ content: css });
  await page.waitForSelector("[data-ready=true]", { timeout: 45_000 });
  // the canvas follows its box with a delay: wait until it really has the new size
  const settled = () => page.evaluate(() => {
    const [c, box] = [document.querySelector<HTMLCanvasElement>("[data-studio] canvas"), document.querySelector("[data-studio]")];
    return !!c && !!box && Math.abs(c.width - box.clientWidth * devicePixelRatio) < 3 && Math.abs(c.height - box.clientHeight * devicePixelRatio) < 3;
  }, null);
  for (let i = 0; !(await settled()); i++) {
    if (i > 100) throw new Error(`${url}: the 3D view never reached its size`);
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(600);
  return page;
}

async function shoot(item: Item) {
  // the card knows the recommended size, so no second copy of the fit logic here
  const html = readFileSync(join(root, "item", item.slug, "card.html"), "utf8");
  const best = /<p class="inline-block bg-tape[^>]*>([^<]+)</.exec(html)?.[1].replaceAll("&amp;", "&");
  if (!best) fail(`${item.slug}: no recommended size found on the card page`);
  const size = wanted ?? best;
  const dir = join("screenshots", item.slug);
  const name = (s: string) => join(dir, `${size.replace(/[^\w.-]+/g, "_")}-${s}.png`);
  if (!thumbsOnly) mkdirSync(dir, { recursive: true });
  const q = `size=${encodeURIComponent(size)}`;

  const figure = async () => {
    const page = await open(`/item/${item.slug}?${q}`, 720, 960, FILL);
    if (size === best) {
      const to = join("public/items", item.slug);
      mkdirSync(to, { recursive: true });
      await sharp(await page.screenshot()).resize(600, 800).webp({ quality: 82 }).toFile(join(to, "render.webp"));
      if (existsSync(join(root, "items"))) { mkdirSync(join(root, "items", item.slug), { recursive: true }); await sharp(join(to, "render.webp")).toFile(join(root, "items", item.slug, "render.webp")); }
    }
    if (!thumbsOnly) {
      await page.evaluate(([note, s]) => {
        const p = document.createElement("p");
        p.textContent = `Size ${s}. ${note}`;
        p.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99;text-align:center;font-size:14px;margin:0;padding:12px;background:#dfe4e6";
        document.body.append(p);
      }, [NOTE, size]);
      const click = (sel: string) => page.evaluate((s) => document.querySelector<HTMLElement>(s)?.click(), sel);
      for (const v of ["front", "side", "back"]) {
        await click(`[data-view=${v}]`);
        await page.waitForTimeout(500);
        await page.screenshot({ path: name(v) });
      }
      await click("[data-view=front]");
      await click("[data-heat]");
      await page.waitForTimeout(1500);
      await page.screenshot({ path: name("heatmap") });
    }
    await page.close();
  };
  const card = async () => {
    const page = await open(`/item/${item.slug}/card?${q}`, 540, 675);
    await page.screenshot({ path: name("card") });
    await page.close();
  };
  await Promise.all(thumbsOnly ? [figure()] : [figure(), card()]);
  console.log(thumbsOnly ? `${item.slug}: thumbnail in ${size}` : `${item.slug} in ${size} → ${dir}/ (recommended: ${best})`);
}

try {
  const queue = [...items];
  await Promise.all([0, 1].map(async () => { for (let i = queue.shift(); i; i = queue.shift()) await shoot(i); }));
} finally {
  await browser.close();
  server.close();
}
