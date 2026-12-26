import type { GarmentMeta } from "@/lib/garment/assemble";

const NAMES: Record<string, string> = { front: "Front", back: "Back", sleeveL: "Sleeve", frontL: "Front leg", backL: "Back leg" };

/** The cut pieces of every size laid over each other, the way a graded pattern is drawn. */
export function PatternNest({ nest, sizes, active }: { nest: GarmentMeta["nest"]; sizes: string[]; active: number }) {
  let x = 0;
  const pieces = nest.map((n) => {
    const all = n.outlines.flat();
    const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
    const [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
    const at = x - x0;
    x += x1 - x0 + 7;
    return { ...n, at, y0, y1, mid: (x0 + x1) / 2 };
  });
  const h = Math.max(...pieces.map((p) => p.y1 - p.y0));
  const path = (o: [number, number][], dx: number, dy: number) => `M${o.map(([a, b]) => `${(a + dx).toFixed(1)} ${(b + dy).toFixed(1)}`).join("L")}Z`;
  return (
    <svg viewBox={`-1 -1 ${x - 5} ${h + 9}`} className="block w-full" role="img" aria-label={`Pattern pieces in sizes ${sizes.join(", ")}, ${sizes[active]} highlighted`}>
      {pieces.map((p) => (
        <g key={p.panel}>
          <path d={path(p.outlines[active], p.at, -p.y0)} fill="var(--color-chalk)" />
          {p.outlines.map((o, i) => i !== active && <path key={i} d={path(o, p.at, -p.y0)} fill="none" stroke="var(--color-thread)" strokeWidth={0.25} strokeDasharray="1.4 0.9" opacity={0.75} />)}
          <path d={path(p.outlines[active], p.at, -p.y0)} fill="none" stroke="var(--color-ink)" strokeWidth={0.7} strokeLinejoin="round" />
          <text x={p.at + p.mid} y={h + 6.5} textAnchor="middle" fontSize={4.2} fill="var(--color-ink)">{NAMES[p.panel] ?? p.panel}</text>
        </g>
      ))}
    </svg>
  );
}
