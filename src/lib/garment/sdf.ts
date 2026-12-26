/** Signed distance to the body on a regular grid (cm). Negative inside. */
export interface Sdf {
  origin: [number, number, number];
  cell: number;
  nx: number;
  ny: number;
  nz: number;
  d: Float32Array;
}
/** exact distances up to here; further out they are propagated cell by cell */
const BAND = 2;

function closestOnTriangle(p: number[], a: number[], b: number[], c: number[], out: number[]) {
  const [abx, aby, abz, acx, acy, acz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const [apx, apy, apz] = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  const set = (v: number, w: number) => {
    out[0] = a[0] + abx * v + acx * w;
    out[1] = a[1] + aby * v + acy * w;
    out[2] = a[2] + abz * v + acz * w;
    out[3] = v;
    out[4] = w;
  };
  if (d1 <= 0 && d2 <= 0) return set(0, 0);
  const [bpx, bpy, bpz] = [p[0] - b[0], p[1] - b[1], p[2] - b[2]];
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return set(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return set(d1 / (d1 - d3), 0);
  const [cpx, cpy, cpz] = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return set(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return set(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return set(1 - w, w);
  }
  const k = 1 / (va + vb + vc);
  set(vb * k, vc * k);
}

export function buildSdf(pos: Float32Array, tris: ArrayLike<number>, cell = 1): Sdf {
  const nV = pos.length / 3;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < nV; v++) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k], pos[v * 3 + k]);
    hi[k] = Math.max(hi[k], pos[v * 3 + k]);
  }
  const pad = 6;
  const origin = lo.map((x) => x - pad) as [number, number, number];
  const [nx, ny, nz] = hi.map((x, k) => Math.ceil((x + pad - origin[k]) / cell) + 1);
  const d = new Float32Array(nx * ny * nz).fill(1e6);
  const sign = new Int8Array(d.length);
  // angle-free vertex normals are enough for a smooth body
  const vn = new Float32Array(pos.length);
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3];
    const [ux, uy, uz, wx, wy, wz] = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2], pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) vn[v + k] += n[k];
  }
  const q = [0, 0, 0, 0, 0];
  const p = [0, 0, 0];
  for (let t = 0; t < tris.length; t += 3) {
    const [ia, ib, ic] = [tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3];
    const P = [ia, ib, ic].map((i) => [pos[i], pos[i + 1], pos[i + 2]]);
    const r = [0, 1, 2].map((k) => [
      Math.max(0, Math.floor((Math.min(P[0][k], P[1][k], P[2][k]) - BAND - origin[k]) / cell)),
      Math.min([nx, ny, nz][k] - 1, Math.ceil((Math.max(P[0][k], P[1][k], P[2][k]) + BAND - origin[k]) / cell)),
    ]);
    for (let z = r[2][0]; z <= r[2][1]; z++) for (let y = r[1][0]; y <= r[1][1]; y++) for (let x = r[0][0]; x <= r[0][1]; x++) {
      p[0] = origin[0] + x * cell; p[1] = origin[1] + y * cell; p[2] = origin[2] + z * cell;
      closestOnTriangle(p, P[0], P[1], P[2], q);
      const [dx, dy, dz] = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const i = x + nx * (y + ny * z);
      if (dist < d[i]) {
        d[i] = dist;
        const [v, w] = [q[3], q[4]];
        const u = 1 - v - w;
        const s = dx * (vn[ia] * u + vn[ib] * v + vn[ic] * w) + dy * (vn[ia + 1] * u + vn[ib + 1] * v + vn[ic + 1] * w) + dz * (vn[ia + 2] * u + vn[ib + 2] * v + vn[ic + 2] * w);
        sign[i] = s >= 0 ? 1 : -1;
      }
    }
  }
  // Outside the band: carry the sign along x, then grow distances with chamfer sweeps.
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) {
    let s = 1;
    for (let x = 0; x < nx; x++) {
      const i = x + nx * (y + ny * z);
      if (d[i] <= BAND) s = sign[i];
      else sign[i] = s;
    }
  }
  const step = [1, nx, nx * ny];
  for (let pass = 0; pass < 2; pass++)
    for (const dir of [1, -1]) {
      for (let q = 0; q < d.length; q++) {
        const i = dir > 0 ? q : d.length - 1 - q;
        for (const st of step) {
          const j = i - dir * st;
          if (j >= 0 && j < d.length && sign[j] === sign[i] && d[j] + cell < d[i]) d[i] = d[j] + cell;
        }
      }
    }
  for (let i = 0; i < d.length; i++) d[i] = Math.min(d[i], 40) * sign[i];
  return { origin, cell, nx, ny, nz, d };
}

/** Trilinear distance and gradient. out = [distance, gx, gy, gz]; gradient is not normalised. */
export function sampleSdf(s: Sdf, x: number, y: number, z: number, out: Float64Array): void {
  const fx = (x - s.origin[0]) / s.cell;
  const fy = (y - s.origin[1]) / s.cell;
  const fz = (z - s.origin[2]) / s.cell;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const iz = Math.floor(fz);
  if (ix < 0 || iy < 0 || iz < 0 || ix >= s.nx - 1 || iy >= s.ny - 1 || iz >= s.nz - 1) {
    out[0] = 6; out[1] = 0; out[2] = 0; out[3] = 0;
    return;
  }
  const [tx, ty, tz] = [fx - ix, fy - iy, fz - iz];
  const i = ix + s.nx * (iy + s.ny * iz);
  const Y = s.nx;
  const Z = s.nx * s.ny;
  const d = s.d;
  const c000 = d[i], c100 = d[i + 1], c010 = d[i + Y], c110 = d[i + Y + 1];
  const c001 = d[i + Z], c101 = d[i + Z + 1], c011 = d[i + Y + Z], c111 = d[i + Y + Z + 1];
  const a00 = c000 + (c100 - c000) * tx, a10 = c010 + (c110 - c010) * tx;
  const a01 = c001 + (c101 - c001) * tx, a11 = c011 + (c111 - c011) * tx;
  const b0 = a00 + (a10 - a00) * ty, b1 = a01 + (a11 - a01) * ty;
  out[0] = b0 + (b1 - b0) * tz;
  out[1] = ((c100 - c000) * (1 - ty) + (c110 - c010) * ty) * (1 - tz) + ((c101 - c001) * (1 - ty) + (c111 - c011) * ty) * tz;
  out[2] = (a10 - a00) * (1 - tz) + (a11 - a01) * tz;
  out[3] = b1 - b0;
}
