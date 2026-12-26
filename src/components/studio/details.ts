import type { Category, Item } from "@/lib/data/schema";
import type { GarmentMeta, PanelMeta } from "@/lib/garment/assemble";
import type { FabricLook } from "@/lib/garment/fabrics";
import * as THREE from "three";

/** What the viewer needs to know to colour and detail a garment. */
export interface GarmentLook {
  category: Category;
  hex: string;
  secondary?: string;
  pattern: Item["pattern"];
  fabric: Item["fabric"]["kind"];
  look: FabricLook;
  neckline: "crew" | "v" | "collar" | "stand" | "hood" | "scoop";
  closure: "none" | "buttons" | "zip";
  ribbed: boolean;
  pockets: "none" | "chest" | "patch" | "jeans" | "kangaroo" | "slant";
}

type Pt = [number, number];
const shade = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(0.97, Math.max(0.02, hsl.l + k)));
  return `#${c.getHexString()}`;
};
const luminance = (hex: string) => { const c = new THREE.Color(hex); return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; };

/** Draws colour, print, seams, stitching and pockets onto the flat pattern pieces. */
export function drawGarment(meta: GarmentMeta, uvd: ArrayLike<number>, g: GarmentLook, swatch: HTMLImageElement | null = null, size = 2048): HTMLCanvasElement {
  const { w: W, h: H } = meta.atlas;
  const s = Math.min(size / W, size / H);
  const cv = document.createElement("canvas");
  cv.width = Math.round(W * s);
  cv.height = Math.round(H * s);
  const c = cv.getContext("2d")!;
  // draw in atlas cm with y pointing up, like the pattern
  c.setTransform(s, 0, 0, -s, 0, H * s);
  c.lineJoin = c.lineCap = "round";
  c.fillStyle = g.hex;
  c.fillRect(0, 0, W, H);

  const at = (p: PanelMeta, i: number, j: number): Pt => {
    const v = (p.start + i + j * (p.cols + 1)) * 2;
    return [(uvd[v] / 65535) * W, (uvd[v + 1] / 65535) * H];
  };
  const row = (p: PanelMeta, j: number, from = 0, to = p.cols) => Array.from({ length: to - from + 1 }, (_, k) => at(p, from + k, j));
  const col = (p: PanelMeta, i: number) => Array.from({ length: p.rows + 1 }, (_, k) => at(p, i, k));
  function outline(p: PanelMeta) {
    const pts = [...row(p, 0), ...col(p, p.cols), ...row(p, p.rows).reverse(), ...col(p, 0).reverse()];
    c.beginPath();
    pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  }

  const second = g.secondary ?? shade(g.hex, luminance(g.hex) > 0.35 ? -0.25 : 0.25);
  const step = g.pattern.scaleCm;
  if (swatch) {
    // mirrored tiles hide the edges of a swatch that was not made to repeat
    const n = Math.max(8, Math.round(step * s));
    const tile = document.createElement("canvas");
    tile.width = tile.height = n * 2;
    const t = tile.getContext("2d")!;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      t.setTransform(i ? -1 : 1, 0, 0, j ? -1 : 1, i ? n * 2 : 0, j ? n * 2 : 0);
      t.drawImage(swatch, 0, 0, n, n);
    }
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = c.createPattern(tile, "repeat")!;
    c.fillRect(0, 0, cv.width, cv.height);
    c.restore();
  } else if (g.pattern.kind !== "solid" && g.pattern.kind !== "image") {
    c.fillStyle = second;
    // centre the print on each piece so stripes and checks run straight and mirror at the seams
    const areas = [...meta.panels.map((p) => ({ x: p.ox, y: p.oy - 200, w: 0, p })), null];
    for (const a of areas) {
      c.save();
      if (a) { outline(a.p); c.clip(); c.translate(a.p.ox, a.p.oy); } else { c.beginPath(); c.rect(0, meta.trimY - 1, W, H); c.clip(); }
      c.globalAlpha = g.pattern.kind === "check" ? 0.6 : 1;
      if (g.pattern.kind !== "stripes") for (let x = -160; x < 260; x += step) c.fillRect(x - step * 0.22, -260, step * 0.44, 520);
      if (g.pattern.kind !== "vertical-stripes") for (let y = -260; y < 260; y += step) c.fillRect(-260, y - step * 0.22, 520, step * 0.44);
      c.restore();
    }
  }

  const dark = luminance(g.hex) < 0.05;
  const seam = dark ? "rgba(255,255,255,0.13)" : "rgba(0,0,0,0.26)";
  const isDenim = g.fabric === "denim";
  const thread = isDenim ? "#b98545" : dark ? "rgba(255,255,255,0.26)" : "rgba(0,0,0,0.34)";

  const line = (pts: Pt[], width = 0.14, color = thread, dash: number[] = [], dx = 0, dy = 0) => {
    c.beginPath();
    pts.forEach(([x, y], k) => (k ? c.lineTo(x + dx, y + dy) : c.moveTo(x + dx, y + dy)));
    c.lineWidth = width;
    c.strokeStyle = color;
    c.setLineDash(dash);
    c.stroke();
    c.setLineDash([]);
  };
  const stitch = (pts: Pt[], dx = 0, dy = 0) => line(pts, isDenim ? 0.16 : 0.12, thread, [0.32, 0.16], dx, dy);
  const local = (p: PanelMeta, pts: Pt[]): Pt[] => pts.map(([x, y]) => [x + p.ox, y + p.oy]);
  const panel = (n: string) => meta.panels.find((p) => p.name === n);

  if (isDenim) {
    // light wash on thighs, knees and seat, plus uneven yarn
    for (const p of meta.panels) {
      c.save();
      outline(p);
      c.clip();
      const [cx, cy] = at(p, Math.round(p.cols * 0.52), Math.round(p.rows * (p.name.startsWith("front") ? 0.58 : 0.74)));
      const r = c.createRadialGradient(cx, cy, 1, cx, cy, 26);
      r.addColorStop(0, "rgba(255,255,255,0.17)");
      r.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = r;
      c.fillRect(cx - 30, cy - 40, 60, 80);
      c.restore();
    }
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 9000; k++) {
      c.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,20,0.06)";
      c.fillRect(rnd() * W, rnd() * H, 0.09, 0.6 + rnd() * 2.4);
    }
  }

  for (const p of meta.panels) { outline(p); c.lineWidth = 0.4; c.strokeStyle = seam; c.stroke(); }

  const ribBand = (p: PanelMeta, height: number) => {
    const base = row(p, 0);
    c.save();
    outline(p);
    c.clip();
    c.beginPath();
    base.forEach(([x, y], k) => (k ? c.lineTo(x, y + height) : c.moveTo(x, y + height)));
    [...base].reverse().forEach(([x, y]) => c.lineTo(x, y - 1));
    c.closePath();
    c.clip();
    const [x0, x1] = [Math.min(...base.map((q) => q[0])), Math.max(...base.map((q) => q[0]))];
    const y0 = Math.min(...base.map((q) => q[1]));
    c.fillStyle = dark ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.16)";
    for (let x = x0; x < x1; x += 0.7) c.fillRect(x, y0 - 1, 0.3, height + 4);
    c.restore();
    line(base, 0.22, seam, [], 0, height);
  };

  const isTop = !!panel("front") && g.category !== "skirt";
  const front = panel("front");
  const back = panel("back");
  if (isTop && front && back) {
    const rib = g.ribbed ? 6 : 0;
    for (const p of [front, back]) { if (rib) ribBand(p, rib); else stitch(row(p, 0), 0, 2); }
    for (const n of ["sleeveL", "sleeveR"]) {
      const p = panel(n);
      if (!p) continue;
      // sleeves run cap (row 0) to cuff (last row)
      const cuff = row(p, p.rows);
      if (g.ribbed && p.rows > 25) {
        c.save(); outline(p); c.clip();
        const y0 = cuff[0][1];
        const [a, b] = [cuff[0][0], cuff[cuff.length - 1][0]];
        c.fillStyle = dark ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.16)";
        for (let x = Math.min(a, b); x < Math.max(a, b); x += 0.7) c.fillRect(x, y0, 0.3, 6.5);
        c.restore();
        line(cuff, 0.22, seam, [], 0, 6.5);
      } else if (g.category === "shirt" && p.rows > 25) { line(cuff, 0.25, seam, [], 0, 6); stitch(cuff, 0, 5.6); stitch(cuff, 0, 0.5); }
      else stitch(cuff, 0, 2);
    }
    // the neck edge: columns whose top row dips below the shoulder line
    for (const p of [front, back]) {
      const top = row(p, p.rows);
      const peak = top.reduce((m, q, k) => (q[1] > top[m][1] + 1e-3 ? k : m), 0);
      const [a, b] = [Math.min(peak, p.cols - peak), Math.max(peak, p.cols - peak)];
      const neck = top.slice(a, b + 1);
      if (g.neckline === "crew" || g.neckline === "v") {
        c.save(); outline(p); c.clip();
        line(neck, 4.5, seam);
        line(neck, 4.1, shade(g.hex, luminance(g.hex) > 0.5 ? -0.035 : 0.02));
        c.restore();
      } else if (g.neckline === "scoop") { c.save(); outline(p); c.clip(); line(neck, 2.3, seam); line(neck, 2.0, g.hex); c.restore(); }
    }
    const hem = -meta.marks.length;
    const under = -meta.marks.underarm;
    const neckY = at(front, front.cols / 2, front.rows)[1] - front.oy;
    if (g.closure === "buttons") {
      const half = g.category === "coat" ? 3.6 : 1.6;
      line(local(front, [[half, neckY + 1], [half, hem]]), 0.28, seam);
      stitch(local(front, [[half - 0.4, neckY + 1], [half - 0.4, hem]]));
      if (g.category === "shirt") stitch(local(front, [[-half + 0.4, neckY + 1], [-half + 0.4, hem]]));
    } else if (g.closure === "zip") {
      line(local(front, [[0, neckY + 1], [0, hem]]), 2.6, seam);
      line(local(front, [[0, neckY + 1], [0, hem]]), 2.2, shade(g.hex, -0.05));
      line(local(front, [[0, neckY + 1], [0, hem]]), 0.75, "#8f959b", [0.16, 0.16]);
    }
    if (g.pockets === "chest" || g.pockets === "patch") {
      const pocket = (x: number, y: number, w: number, h: number) => {
        const pts = local(front, [[x, y], [x + w, y], [x + w, y - h * 0.86], [x + w / 2, y - h], [x, y - h * 0.86], [x, y]]);
        line(pts, 0.3, seam); stitch(pts, 0, -0.35); line(local(front, [[x, y - 2.4], [x + w, y - 2.4]]), 0.14, seam);
      };
      if (g.pockets === "chest") pocket(4.6, under + 3.5, 11, 13);
      else for (const x of [-19, 4]) pocket(x, hem + 26, 15, 18);
    }
    if (g.pockets === "kangaroo") {
      const [b, t] = [hem + rib + 0.2, hem + rib + 19];
      const pts = local(front, [[-16, b], [-16, b + 7], [-10.5, t], [10.5, t], [16, b + 7], [16, b]]);
      line(pts, 0.34, seam); stitch(pts, 0, -0.45);
    }
    if (g.pockets === "slant") for (const k of [-1, 1]) {
      const pts = local(front, [[k * 11, hem + rib + 22], [k * 15.5, hem + rib + 8]]);
      line(pts, 1.7, seam); line(pts, 1.3, shade(g.hex, 0.02));
    }
  }

  const legs = ["frontL", "frontR", "backL", "backR"].map(panel).filter((p): p is PanelMeta => !!p);
  for (const p of legs) {
    const isFront = p.name.startsWith("front");
    const k = p.name.endsWith("L") ? 1 : -1; // outward direction
    const top = row(p, p.rows);
    const [inner, outer] = [top[0], top[top.length - 1]];
    const width = Math.abs(outer[0] - inner[0]);
    line(top, 0.28, seam, [], 0, -4);
    stitch(top, 0, -3.6);
    stitch(top, 0, -0.5);
    for (const f of [0.28, 0.78]) { const x = inner[0] + (outer[0] - inner[0]) * f; const y = inner[1] + (outer[1] - inner[1]) * f; line([[x, y], [x, y - 4.6]], 1.3, seam); line([[x, y], [x, y - 4.4]], 1, shade(g.hex, 0.015)); }
    stitch(row(p, 0), 0, 2.2);
    if (isDenim) { stitch(col(p, 0), k * 0.5); stitch(col(p, p.cols), -k * 0.5); }
    const X = (d: number) => inner[0] + k * d; // cm outward from the centre seam
    const yTop = (d: number) => inner[1] + ((outer[1] - inner[1]) * d) / width - 4;
    if (isFront) {
      // fly
      if (p.name === "frontL") { const y = yTop(0); const j: Pt[] = [[X(3.6), y], [X(3.6), y - 11], [X(3), y - 13.5], [X(1.6), y - 15], [X(0.3), y - 15.6]]; stitch(j); if (isDenim) stitch(j, 0.45, 0.1); }
      if (g.pockets === "jeans") {
        const y = yTop(width);
        const arc: Pt[] = Array.from({ length: 13 }, (_, n) => { const a = (n / 12) * (Math.PI / 2); return [X(width + 1.5 - 12 * Math.cos(a)), y - 9 * Math.sin(a)]; });
        line(arc, 0.3, seam); stitch(arc, -k * 0.4, 0); stitch(arc, -k * 0.9, 0.1);
      } else if (g.pockets !== "none") line([[X(width - 4), yTop(width)], [X(width + 1.8), yTop(width) - 16]], 0.32, seam);
    } else if (g.pockets === "jeans") {
      line([[X(0), yTop(0) - 7.5], [X(width + 3), yTop(width) - 4]], 0.28, seam);
      stitch([[X(0), yTop(0) - 8], [X(width + 3), yTop(width) - 4.5]]);
      const [x, y, w] = [4.2, yTop(4) - 9, 13.5];
      const pts: Pt[] = [[X(x), y], [X(x + w), y + 0.9], [X(x + w - 0.7), y - 12], [X(x + w / 2), y - 15], [X(x + 0.7), y - 12.6], [X(x), y]];
      line(pts, 0.34, seam); stitch(pts, 0, -0.4); stitch([[X(x), y - 1.4], [X(x + w), y - 0.5]]);
    } else if (g.pockets !== "none") { line([[X(5), yTop(5) - 7], [X(17), yTop(17) - 7]], 0.9, seam); line([[X(5), yTop(5) - 7], [X(17), yTop(17) - 7]], 0.5, shade(g.hex, -0.03)); }
  }
  if (g.category === "skirt" && front && back) for (const p of [front, back]) { line(row(p, p.rows), 0.28, seam, [], 0, -3.8); stitch(row(p, 0), 0, 3); }

  if (g.neckline === "collar") { const y = H - 2; line([[2, y - 0.7], [W, y - 0.7]], 0.12, thread, [0.32, 0.16]); }
  return cv;
}

/** Small tileable normal map for the weave. */
export function weaveNormal(kind: FabricLook["weave"]): THREE.DataTexture {
  const N = 64;
  const h = new Float32Array(N * N);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const T = Math.PI * 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const [u, v] = [x / N, y / N];
    let z = 0;
    if (kind === "jersey") z = Math.abs(Math.sin(T * (u * 2 + 0.12 * Math.sin(T * v * 4)))) * 0.8;
    else if (kind === "rib") z = Math.pow(Math.abs(Math.sin(Math.PI * u * 2)), 0.6);
    else if (kind === "knit") { const a = Math.abs(((u * 2) % 1) - 0.5) * 2; z = 0.5 + 0.5 * Math.sin(T * (v * 3 + a * 0.6)) * (1 - 0.4 * a) - (a > 0.85 ? 0.6 : 0); }
    else if (kind === "plain") z = (Math.floor(u * 8) + Math.floor(v * 8)) % 2 ? Math.sin(Math.PI * ((u * 8) % 1)) : Math.sin(Math.PI * ((v * 8) % 1));
    else if (kind === "twill") z = 0.5 + 0.5 * Math.sin(T * (u * 4 + v * 4));
    else if (kind === "fleece") z = rnd();
    h[x + y * N] = z;
  }
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = h[((x + 1) % N) + y * N] - h[((x + N - 1) % N) + y * N];
    const dy = h[x + ((y + 1) % N) * N] - h[x + ((y + N - 1) % N) * N];
    const l = Math.hypot(dx, dy, 1);
    d.set([128 - (dx / l) * 127, 128 - (dy / l) * 127, 128 + (1 / l) * 127, 255], (x + y * N) * 4);
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
