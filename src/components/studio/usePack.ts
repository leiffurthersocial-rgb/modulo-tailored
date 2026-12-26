"use client";
import { useEffect, useState } from "react";
import { invalidate } from "@react-three/fiber";
import { unpack, type PackArray } from "@/lib/pack";

type Loaded<M> = { arrays: Record<string, PackArray>; meta: M };
const cache = new Map<string, Promise<Loaded<unknown>>>();

export function loadPack<M>(url: string): Promise<Loaded<M>> {
  if (!cache.has(url)) {
    const p = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return unpack(await r.arrayBuffer());
    });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return cache.get(url) as Promise<Loaded<M>>;
}

export function usePack<M>(url: string): { data: Loaded<M> | null; failed: boolean } {
  const [state, set] = useState<{ url: string; data: Loaded<M> | null; failed: boolean }>({ url, data: null, failed: false });
  useEffect(() => {
    let live = true;
    loadPack<M>(url).then(
      (data) => { if (live) { set({ url, data, failed: false }); invalidate(); } },
      () => live && set({ url, data: null, failed: true }),
    );
    return () => { live = false; };
  }, [url]);
  return state.url === url ? state : { data: null, failed: false };
}
