"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { zoneSentence, type FitReport } from "@/lib/fit/engine";
import type { Framing } from "@/lib/garment/look";
import { HeatLegend } from "./FitZones";
import { SizeTape } from "./SizeTape";
import { Body } from "./studio/Body";
import type { GarmentLook } from "./studio/details";
import { Garment, heatOf } from "./studio/Garment";
import { Disclaimer, Studio } from "./studio/Studio";
import { usePack } from "./studio/usePack";

export interface CompareItem { slug: string; name: string; brand: string; look: GarmentLook; framing: Framing; report: FitReport }
interface Pick { slug: string; size: number }

const bestOf = (i: CompareItem) => i.report.sizes.findIndex((s) => s.label === i.report.recommended);

export function CompareViewer({ items }: { items: CompareItem[] }) {
  const get = (slug: string) => items.find((i) => i.slug === slug) ?? items[0];
  const neighbour = (i: CompareItem) => { const b = bestOf(i); return b + 1 < i.report.sizes.length ? b + 1 : Math.max(0, b - 1); };
  // Default: the first item in your size next to one size up.
  const [picks, setPicks] = useState<[Pick, Pick]>([{ slug: items[0].slug, size: bestOf(items[0]) }, { slug: items[0].slug, size: neighbour(items[0]) }]);
  const [heat, setHeat] = useState(false);

  // Links carry the choice: ?a=slug:size&b=slug:size
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const read = (v: string | null): Pick | null => {
      if (!v) return null;
      const cut = v.indexOf(":");
      const item = items.find((i) => i.slug === (cut < 0 ? v : v.slice(0, cut)));
      if (!item) return null;
      const s = cut < 0 ? -1 : item.report.sizes.findIndex((x) => x.label === v.slice(cut + 1));
      return { slug: item.slug, size: s < 0 ? bestOf(item) : s };
    };
    const a = read(q.get("a"));
    const b = read(q.get("b"));
    if (a) { const it = items.find((i) => i.slug === a.slug)!; const up = a.size + 1 < it.report.sizes.length ? a.size + 1 : Math.max(0, a.size - 1); setPicks([a, b ?? { slug: a.slug, size: up }]); }
  }, [items]);
  const change = (n: 0 | 1, p: Pick) => setPicks((old) => {
    const next: [Pick, Pick] = n === 0 ? [p, old[1]] : [old[0], p];
    const text = (x: Pick) => `${x.slug}:${get(x.slug).report.sizes[x.size].label}`;
    window.history.replaceState(null, "", `?a=${encodeURIComponent(text(next[0]))}&b=${encodeURIComponent(text(next[1]))}`);
    return next;
  });

  const pair = picks.map((p) => ({ item: get(p.slug), size: p.size }));
  const framing: Framing = { bottom: Math.min(...pair.map((p) => p.item.framing.bottom)), top: Math.max(...pair.map((p) => p.item.framing.top)), headTop: pair[0].item.framing.headTop };
  const body = usePack("/generated/body.bin");
  const a = usePack(`/generated/items/${pair[0].item.slug}.bin`);
  const b = usePack(`/generated/items/${pair[1].item.slug}.bin`);

  return (
    <>
      <Studio
        label={pair.map((p) => `${p.item.name} in size ${p.item.report.sizes[p.size].label}`).join(" next to ")}
        framing={framing}
        ready={!!body.data && !!a.data && !!b.data}
        className="h-[58dvh] sm:h-[68dvh]"
        captions={pair.map((p, i) => <span key={i} className="bg-ink px-2 text-xl font-bold text-tape">{p.item.report.sizes[p.size].label}</span>)}
      >
        {pair.map((p, i) => (
          <group key={i}><Body /><Garment slug={p.item.slug} size={p.size} look={p.item.look} heat={heat ? heatOf(p.item.report.sizes[p.size]) : null} /></group>
        ))}
      </Studio>
      <div className="px-4 pt-3 sm:px-8">
        <button type="button" data-heat aria-pressed={heat} onClick={() => setHeat((v) => !v)} className="min-h-11 rounded-full border-2 border-ink px-4 text-[0.95rem] aria-pressed:bg-ink aria-pressed:text-chalk">Fit heatmap</button>
        {heat && <HeatLegend className="pt-3" />}
        <Disclaimer className="pt-3" />
      </div>
      <div className="mt-8 grid gap-12 px-4 sm:grid-cols-2 sm:gap-10 sm:px-8">
        {pair.map(({ item, size }, i) => {
          const n = i as 0 | 1;
          const fit = item.report.sizes[size];
          return (
            <section key={i} className="min-w-0" aria-label={n === 0 ? "Left" : "Right"}>
              <label className="mb-3 block">
                <span className="mb-1 block text-sm text-thread">{n === 0 ? "Left" : "Right"}</span>
                <select value={item.slug} onChange={(e) => change(n, { slug: e.target.value, size: bestOf(get(e.target.value)) })} className="min-h-12 w-full border-b-2 border-ink bg-transparent text-xl font-semibold">
                  {items.map((o) => <option key={o.slug} value={o.slug}>{o.name}, {o.brand}</option>)}
                </select>
              </label>
              <SizeTape name={`Size, ${n === 0 ? "left" : "right"}`} sizes={item.report.sizes.map((s) => s.label)} active={size} recommended={item.report.recommended} onPick={(s) => change(n, { slug: item.slug, size: s })} />
              <ul className="mt-5 space-y-1.5">{fit.zones.map((z) => <li key={z.id}>{zoneSentence(z)}</li>)}</ul>
              <Link href={`/item/${item.slug}?size=${encodeURIComponent(fit.label)}`} className="mt-5 inline-block underline underline-offset-4">Open {item.name}</Link>
            </section>
          );
        })}
      </div>
    </>
  );
}
