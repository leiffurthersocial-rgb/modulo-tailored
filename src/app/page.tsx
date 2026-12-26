import Link from "next/link";
import { getItems, getReport, getShape, getThumb } from "@/lib/data/site";
import type { Item } from "@/lib/data/schema";
import { summarise } from "@/lib/fit/engine";
import { formatPrice } from "@/lib/format";

/** Flat drawing of the garment's front, used until a render exists. */
function Sketch({ item }: { item: Item }) {
  const { nest, sizes } = getShape(item.slug);
  const report = getReport(item);
  const k = Math.max(0, sizes.indexOf(report.recommended));
  const legs = nest.find((n) => n.panel === "frontL");
  const shapes: [number, number][][] = legs ? [legs.outlines[k], legs.outlines[k].map(([x, y]) => [-x, y])] : [nest[0].outlines[k]];
  const all = shapes.flat();
  const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  return (
    <svg viewBox={`${x0 - 12} ${y0 - 8} ${x1 - x0 + 24} ${y1 - y0 + 16}`} className="size-full" aria-hidden>
      {shapes.map((s, i) => <path key={i} d={`M${s.map((p) => p.join(" ")).join("L")}Z`} fill={item.color.hex} stroke="var(--color-ink)" strokeWidth={0.5} />)}
    </svg>
  );
}

function Tile({ item, eager }: { item: Item; eager: boolean }) {
  const report = getReport(item);
  const thumb = getThumb(item.slug);
  const price = formatPrice(item.price);
  return (
    <li>
      <Link href={`/item/${item.slug}`} className="group block">
        <div className="aspect-[3/4] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {thumb ? <img src={thumb} alt={`${item.name} on your body in size ${report.recommended}`} loading={eager ? "eager" : "lazy"} className="size-full object-cover" /> : <Sketch item={item} />}
        </div>
        <div className="flex items-start justify-between gap-3 pt-3">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold leading-tight tracking-tight underline-offset-4 group-hover:underline">{item.name}</h3>
            <p className="text-[0.95rem]">{item.brand}{price && <span className="figure">, {price}</span>}</p>
            <p className="text-sm text-thread">{summarise(report)}</p>
          </div>
          <span className="shrink-0 bg-tape px-2 py-0.5 text-lg font-bold" title="Recommended size"><span className="sr-only">Your size: </span>{report.recommended}</span>
        </div>
      </Link>
    </li>
  );
}

export default function Closet() {
  const items = getItems();
  const real = items.filter((i) => !i.isDemo);
  const demo = items.filter((i) => i.isDemo);
  const grid = "grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-8 md:grid-cols-3 xl:grid-cols-4";
  return (
    <div className="px-4 pb-20 sm:px-8">
      <h1 className="display max-w-5xl pb-8 pt-8 text-[clamp(2.5rem,9.5vw,7rem)] sm:pt-12">Tried on before it ships</h1>
      {real.length > 0 && <ul className={grid}>{real.map((i, n) => <Tile key={i.slug} item={i} eager={n < 4} />)}</ul>}
      {demo.length > 0 && (
        <section className={real.length ? "mt-20" : ""}>
          <div className="mb-6 max-w-prose">
            <h2 className="text-2xl font-semibold tracking-tight">Example garments</h2>
            <p>{real.length ? "Invented pieces, one per garment type." : "Nothing here is a real product yet. Paste a product link into Claude Code to add the first one."}</p>
          </div>
          <ul className={grid}>{demo.map((i, n) => <Tile key={i.slug} item={i} eager={!real.length && n < 4} />)}</ul>
        </section>
      )}
      <p className="mt-16 text-sm text-thread">Approximation – real fit depends on cut, fabric and posture.</p>
    </div>
  );
}
