"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { FitReport, SizeFit } from "@/lib/fit/engine";
import { zoneSentence } from "@/lib/fit/engine";
import type { GarmentMeta } from "@/lib/garment/assemble";
import type { Framing } from "@/lib/garment/look";
import { FitZones, HeatLegend } from "./FitZones";
import { PatternNest } from "./PatternNest";
import { SizeTape } from "./SizeTape";
import { Body } from "./studio/Body";
import type { GarmentLook } from "./studio/details";
import { Garment, heatOf } from "./studio/Garment";
import { Disclaimer, Studio, type View } from "./studio/Studio";
import { usePack } from "./studio/usePack";


export interface ViewerItem {
  slug: string;
  name: string;
  look: GarmentLook;
  framing: Framing;
  report: FitReport;
  nest: GarmentMeta["nest"];
}

const viewFrom = (v: string | null | undefined): View => (v === "side" || v === "back" ? v : "front");

function useParams() {
  const [p, set] = useState<URLSearchParams | null>(null);
  useEffect(() => { set(new URLSearchParams(window.location.search)); }, []);
  return p;
}

export function ItemViewer({ item, children }: { item: ViewerItem; children: React.ReactNode }) {
  const { report } = item;
  const sizes = report.sizes.map((s) => s.label);
  const best = sizes.indexOf(report.recommended);
  const [size, setSize] = useState(best);
  const [heat, setHeat] = useState(false);
  const [row, setRow] = useState(false);
  const params = useParams();
  // Links may preselect: ?size=L&heat=1
  useEffect(() => {
    if (!params) return;
    const i = sizes.indexOf(params.get("size") ?? "");
    if (i >= 0) setSize(i);
    if (params.get("heat")) setHeat(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const body = usePack("/generated/body.bin");
  const cloth = usePack(`/generated/items/${item.slug}.bin`);
  const fit = report.sizes[size];
  const levels = useMemo(() => report.sizes.map(heatOf), [report]);
  // the chosen size between its neighbours
  const start = Math.max(0, Math.min(size - 1, sizes.length - 3));
  const shownSizes = sizes.map((_, i) => i).slice(start, start + 3);
  const failed = body.failed || cloth.failed;

  const toggle = "min-h-11 rounded-full border-2 border-ink px-4 text-[0.95rem] aria-pressed:bg-ink aria-pressed:text-chalk";
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-12 lg:px-8">
      <div className="lg:sticky lg:top-3 lg:self-start">
        <figure>
          <Studio
            label={`${item.name} in size ${sizes[size]} on your body`}
            framing={item.framing}
            ready={!!body.data && !!cloth.data}
            initialView={viewFrom(params?.get("view"))}
            className="h-[66dvh] lg:h-[calc(100dvh-15rem)] lg:min-h-[420px]"
            {...(row ? { captions: shownSizes.map((i) => <Caption key={i} label={sizes[i]} note={i === best ? "your size" : ""} on={i === size} />) } : {})}
          >
            {row
              ? shownSizes.map((i) => <group key={i}><Body /><Garment slug={item.slug} size={i} look={item.look} heat={heat ? levels[i] : null} /></group>)
              : <group><Body /><Garment slug={item.slug} size={size} look={item.look} heat={heat ? levels[size] : null} /></group>}
          </Studio>
          {failed && <p className="p-4">The 3D model did not load. Reload the page to try again.</p>}
          <SizeTape sizes={sizes} active={size} recommended={report.recommended} onPick={setSize} name="Size" />
          <div className="flex flex-wrap items-center gap-2 px-4 pt-3 lg:px-0">
            <button type="button" className={toggle} aria-pressed={heat} data-heat onClick={() => setHeat((v) => !v)}>Fit heatmap</button>
            {sizes.length > 1 && <button type="button" className={toggle} aria-pressed={row} data-row onClick={() => setRow((v) => !v)}>Sizes side by side</button>}
            <Link href={`/compare?a=${item.slug}:${encodeURIComponent(sizes[size])}`} className="ml-auto underline underline-offset-4">Compare with…</Link>
          </div>
          {heat && <HeatLegend className="px-4 pt-3 lg:px-0" />}
          <figcaption className="px-4 pt-3 lg:px-0"><Disclaimer /></figcaption>
        </figure>
      </div>

      <div className="px-4 pb-20 pt-10 lg:px-0 lg:pt-6">
        {children}
        <section className="mt-10">
          <h2 className="text-2xl font-semibold tracking-tight">{size === best ? `How ${sizes[size]} fits` : `How ${sizes[size]} would fit instead`}</h2>
          <p className="mb-6 mt-2 max-w-prose">{topTwo(fit)}</p>
          <FitZones fit={fit} />
        </section>
        <section className="mt-14">
          <h2 className="text-2xl font-semibold tracking-tight">Cut from this pattern</h2>
          <p className="mb-5 mt-2 max-w-prose">Every size drafted from the size chart and laid over each other, with {sizes[size]} in solid line.</p>
          <PatternNest nest={item.nest} sizes={sizes} active={size} />
        </section>
      </div>
    </div>
  );
}

const Caption = ({ label, note, on }: { label: string; note: string; on: boolean }) => (
  <span className="block whitespace-nowrap text-center leading-tight"><span className={`text-xl font-bold inline-block px-2 ${on ? "bg-ink text-tape" : "bg-chalk"}`}>{label}</span>{note && <span className="block bg-tape px-1.5 text-xs">{note}</span>}</span>
);

/** The two zones that matter most for this size, in words. */
function topTwo(fit: SizeFit) {
  return [...fit.zones].sort((a, b) => b.weight * (0.4 + Math.abs(b.level)) - a.weight * (0.4 + Math.abs(a.level))).slice(0, 2).map(zoneSentence).join(" ");
}
