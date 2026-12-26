import type { Metadata } from "next";
import { ItemViewer } from "@/components/ItemViewer";
import { getItems, getProfile, getReport, getShape } from "@/lib/data/site";
import { CONFIDENCE, formatPrice } from "@/lib/format";
import { framingFor, lookOf } from "@/lib/garment/look";

export const dynamicParams = false;
export const generateStaticParams = () => getItems().map((i) => ({ slug: i.slug }));
type Props = { params: Promise<{ slug: string }> };

const find = async (p: Props["params"]) => { const { slug } = await p; return getItems().find((i) => i.slug === slug)!; };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const i = await find(params);
  return { title: `${i.name} by ${i.brand}` };
}

export default async function ItemPage({ params }: Props) {
  const item = await find(params);
  const { profile } = getProfile();
  const report = getReport(item);
  const shape = getShape(item.slug);
  const price = formatPrice(item.price);
  return (
    <ItemViewer item={{ slug: item.slug, name: item.name, look: lookOf(item), framing: framingFor(item, shape.bounds, profile.measurements.height), report, nest: shape.nest }}>
      <p className="text-lg">{item.brand}{price && <span className="figure float-right">{price}</span>}</p>
      <h1 className="display mt-1 text-[clamp(2.6rem,8vw,4.75rem)] [overflow-wrap:anywhere]">{item.name}</h1>
      <p className="mt-6 text-2xl font-semibold tracking-tight">Take size {report.recommended}{report.runnerUp && <span className="font-normal">, or {report.runnerUp} as second choice</span>}.</p>
      <p className="mt-2 max-w-prose">{CONFIDENCE[report.confidence]} {report.confidenceReasons.join(" ")}</p>
      {item.url && <a href={item.url} rel="noreferrer noopener" target="_blank" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-ink px-6 text-lg font-semibold text-chalk">Open at {new URL(item.url).hostname.replace(/^www2?\./, "")}</a>}

      <dl className="mt-10 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="text-thread">Colour</dt><dd>
          <span className="flex items-center gap-2"><span className="size-4 shrink-0 rounded-full ring-1 ring-ink/30" style={{ background: item.color.hex }} />{item.color.name}</span>
          {item.otherColors.length > 0 && (
            <ul aria-label="Also available in" className="mt-1.5 flex flex-wrap gap-1.5">
              {item.otherColors.map((c) => <li key={c.name} title={c.name} className="size-4 rounded-full ring-1 ring-ink/30" style={{ background: c.hex }}><span className="sr-only">{c.name}</span></li>)}
            </ul>
          )}
        </dd>
        <dt className="text-thread">Fabric</dt><dd>{item.fabric.composition}{item.fabric.stretchPct > 0 ? `, stretches about ${item.fabric.stretchPct}%` : ", no stretch"}</dd>
        <dt className="text-thread">Cut</dt><dd><span className="capitalize">{item.fit.intended}</span>{item.fit.description && `. ${item.fit.description}`}</dd>
        {item.model && <><dt className="text-thread">Model</dt><dd>{item.model.heightCm} cm tall, wears {item.model.sizeWorn}</dd></>}
        <dt className="text-thread">Size chart</dt><dd>{item.sizeChart.sourceUrl ? <a className="underline underline-offset-4" href={item.sizeChart.sourceUrl} rel="noreferrer noopener" target="_blank">{item.sizeChart.source}</a> : item.sizeChart.source}</dd>
      </dl>
      {item.estimates.length > 0 && (
        <details className="mt-6 max-w-prose">
          <summary className="cursor-pointer font-semibold">What is estimated here</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">{item.estimates.map((e) => <li key={e.field}><span className="font-semibold">{e.field}</span>: {e.reason}</li>)}</ul>
        </details>
      )}
      {item.images.length > 0 && (
        <div className="mt-8 flex snap-x gap-3 overflow-x-auto">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {item.images.map((im) => <img key={im.src} src={im.src} alt={im.alt} loading="lazy" className="h-72 snap-start object-cover" />)}
        </div>
      )}
    </ItemViewer>
  );
}
