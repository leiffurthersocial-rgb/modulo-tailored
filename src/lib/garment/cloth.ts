/** Sewing-pattern panels stitched into one cloth mesh. Pattern coordinates are cm. */
export type P2 = [number, number];
export type P3 = [number, number, number];

export interface Panel {
  name: string;
  cols: number;
  rows: number;
  /** first render vertex */
  start: number;
  at(i: number, j: number): number;
}

export interface Cloth {
  /** render vertex → particle */
  particle: Uint16Array;
  nParticles: number;
  /** triangles over render vertices */
  tris: Uint32Array;
  /** pattern position per render vertex, cm */
  uv: Float32Array;
  panels: Panel[];
  /** starting position per particle */
  init: Float32Array;
}

export class ClothBuilder {
  private uv: number[] = [];
  private pos: number[] = [];
  private tris: number[] = [];
  private parent: number[] = [];
  readonly panels: Panel[] = [];

  /** A grid of (cols+1)×(rows+1) vertices. `outward` false flips the triangles. */
  panel(name: string, cols: number, rows: number, flat: (i: number, j: number) => P2, place: (i: number, j: number) => P3, outward = true): Panel {
    const start = this.uv.length / 2;
    const at = (i: number, j: number) => start + i + j * (cols + 1);
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      this.uv.push(...flat(i, j));
      this.pos.push(...place(i, j));
      this.parent.push(this.parent.length);
    }
    const tri = (a: number, b: number, c: number) => (outward ? this.tris.push(a, b, c) : this.tris.push(a, c, b));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      // alternate diagonals so the cloth has no preferred shear direction
      if ((i + j) & 1) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); }
    }
    const p: Panel = { name, cols, rows, start, at };
    this.panels.push(p);
    return p;
  }

  private find(x: number): number {
    while (this.parent[x] !== x) x = this.parent[x] = this.parent[this.parent[x]];
    return x;
  }
  sew(a: number, b: number) {
    const [x, y] = [this.find(a), this.find(b)];
    if (x !== y) this.parent[Math.max(x, y)] = Math.min(x, y);
  }
  position(v: number): P3 {
    return [this.pos[v * 3], this.pos[v * 3 + 1], this.pos[v * 3 + 2]];
  }
  flat(v: number): P2 {
    return [this.uv[v * 2], this.uv[v * 2 + 1]];
  }

  build(): Cloth {
    const id = new Map<number, number>();
    const n = this.parent.length;
    const particle = new Uint16Array(n);
    const sum: number[] = [];
    const count: number[] = [];
    for (let v = 0; v < n; v++) {
      const r = this.find(v);
      if (!id.has(r)) { id.set(r, id.size); sum.push(0, 0, 0); count.push(0); }
      const p = id.get(r)!;
      particle[v] = p;
      for (let k = 0; k < 3; k++) sum[p * 3 + k] += this.pos[v * 3 + k];
      count[p]++;
    }
    if (id.size > 65535) throw new Error("garment mesh too fine");
    return {
      particle,
      nParticles: id.size,
      tris: Uint32Array.from(this.tris),
      uv: Float32Array.from(this.uv),
      panels: this.panels,
      init: Float32Array.from(sum, (s, i) => s / count[Math.floor(i / 3)]),
    };
  }
}
