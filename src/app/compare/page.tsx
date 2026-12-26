import type { Metadata } from "next";
import { CompareViewer, type CompareItem } from "@/components/CompareViewer";
import { getItems, getProfile, getReport, getShape } from "@/lib/data/site";
import { framingFor, lookOf } from "@/lib/garment/look";

export const metadata: Metadata = { title: "Compare" };

export default function ComparePage() {
  const { profile } = getProfile();
  const items: CompareItem[] = getItems().map((item) => ({
    slug: item.slug, name: item.name, brand: item.brand, look: lookOf(item),
    framing: framingFor(item, getShape(item.slug).bounds, profile.measurements.height), report: getReport(item),
  }));
  return (
    <div className="pb-20">
      <h1 className="display px-4 pb-4 pt-6 text-[clamp(2.5rem,7vw,4.5rem)] sm:px-8">Compare</h1>
      {items.length ? <CompareViewer items={items} /> : <p className="px-4 sm:px-8">Add an item first, then come back to compare sizes.</p>}
    </div>
  );
}
