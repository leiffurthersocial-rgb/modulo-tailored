/** Minimal binary container shared by the build script (write) and the viewer (read). */
export type PackArray = Int16Array | Uint16Array | Int8Array | Uint8Array | Uint32Array | Float32Array;
const TYPES = { i16: Int16Array, u16: Uint16Array, i8: Int8Array, u8: Uint8Array, u32: Uint32Array, f32: Float32Array } as const;
type TypeName = keyof typeof TYPES;

const nameOf = (a: PackArray): TypeName => (Object.keys(TYPES) as TypeName[]).find((k) => a instanceof TYPES[k])!;
const pad4 = (n: number) => (n + 3) & ~3;

/** Layout: u32 header length, JSON header (padded), then the 4-byte aligned arrays. */
export function pack(arrays: Record<string, PackArray>, meta: unknown = {}): Uint8Array {
  let at = 0;
  const entries = Object.entries(arrays).map(([name, a]) => {
    const e = { name, type: nameOf(a), length: a.length, offset: at };
    at += pad4(a.byteLength);
    return e;
  });
  const head = new TextEncoder().encode(JSON.stringify({ entries, meta }));
  const start = 4 + pad4(head.length);
  const out = new Uint8Array(start + at).fill(0);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  entries.forEach((e) => {
    const a = arrays[e.name];
    out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), start + e.offset);
  });
  return out;
}

export function unpack<M = unknown>(buf: ArrayBuffer): { arrays: Record<string, PackArray>; meta: M } {
  const n = new DataView(buf).getUint32(0, true);
  const { entries, meta } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const start = 4 + pad4(n);
  const arrays: Record<string, PackArray> = {};
  for (const e of entries as { name: string; type: TypeName; length: number; offset: number }[])
    arrays[e.name] = new TYPES[e.type](buf, start + e.offset, e.length);
  return { arrays, meta };
}

/** Positions travel as 0.1 mm integers. */
export const POS_SCALE = 100;
export const quantize = (p: ArrayLike<number>) => Int16Array.from(p, (x) => Math.round(x * POS_SCALE));
export const dequantize = (q: ArrayLike<number>) => Float32Array.from(q, (x) => x / POS_SCALE);
