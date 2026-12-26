"use client";
import { useEffect, useState } from "react";
import { HEAT } from "@/lib/fit/colors";
import type { ViewerItem } from "./ItemViewer";
import { Body } from "./studio/Body";
import { Garment } from "./studio/Garment";
import { Disclaimer, Studio } from "./studio/Studio";
import { usePack } from "./studio/usePack";

export function ShareCard({ item, brand, price }: { item: ViewerItem; brand: string; price: string | null }) {
  const { report } = item;
  const best = report.sizes.findIndex((s) => s.label === report.recommended);
  const [size, setSize] = useState(best);
  useEffect(() => {
    const i = report.sizes.findIndex((s) => s.label === new URLSearchParams(window.location.search).get("size"));
    if (i >= 0) setSize(i);
  }, [report]);
  const body = usePack("/generated/body.bin");
  const cloth = usePack(`/generated/items/${item.slug}.bin`);
  // trousers and skirts are framed from the ribs down, which would cut the face off here
  const full = item.framing.top < item.framing.headTop;
  const fit = report.sizes[size];
  const zones = [...fit.zones].sort((a, b) => b.weight * (0.6 + Math.abs(b.level)) - a.weight * (0.6 + Math.abs(a.level))).slice(0, 4);
  return (
    <div className="fixed inset-0 z-40 overflow-auto bg-backdrop">
      <article data-card className="relative h-[675px] w-[540px] overflow-hidden bg-backdrop">
        <Studio label={`${item.name} in size ${fit.label}`} framing={full ? { bottom: -4, top: item.framing.headTop + 4, headTop: item.framing.headTop } : item.framing} ready={!!body.data && !!cloth.data} controls={false} className="!absolute bottom-0 right-0 h-[560px] w-[356px]">
          <Body />
          <Garment slug={item.slug} size={size} look={item.look} heat={null} />
        </Studio>
        <div className="absolute inset-x-6 top-5 z-10">
          <p className="text-sm">{brand}{price && <span className="figure">, {price}</span>}</p>
          <h1 className={`display ${item.name.length > 22 ? "line-clamp-2 text-[1.9rem]" : "text-[2.75rem]"}`}>{item.name}</h1>
        </div>
        <div className="absolute bottom-6 left-6 w-[180px]">
          <p className="inline-block bg-tape px-3 py-1 text-[4rem] font-bold leading-none [font-stretch:115%]">{fit.label}</p>
          <p className="mb-5 mt-2 text-sm font-semibold leading-snug">{size === best ? "is your size" : `is not your best size, take ${report.recommended}`}</p>
          <ul className="space-y-2 text-sm leading-snug">
            {zones.map((z) => (
              <li key={z.id} className="flex gap-2">
                <span className="mt-1 size-3 shrink-0 rounded-full ring-1 ring-ink/30" style={{ background: HEAT[z.verdict] }} />
                <span><span className="font-semibold">{z.name}</span> {z.label}</span>
              </li>
            ))}
          </ul>
          <Disclaimer className="mt-6 !text-[0.65rem] leading-snug" />
        </div>
      </article>
    </div>
  );
}
