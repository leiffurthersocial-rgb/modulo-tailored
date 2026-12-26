import { ShareCard } from "@/components/ShareCard";
import { getItems, getProfile, getReport, getShape } from "@/lib/data/site";
import { formatPrice } from "@/lib/format";
import { framingFor, lookOf } from "@/lib/garment/look";

export const dynamicParams = false;
export const generateStaticParams = () => getItems().map((i) => ({ slug: i.slug }));

/** The share card that `npm run shots` photographs: 540 × 675 CSS px. */
export default async function CardPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = getItems().find((i) => i.slug === slug)!;
  const shape = getShape(slug);
  return (
    <ShareCard
      brand={item.brand}
      price={formatPrice(item.price)}
      item={{ slug, name: item.name, look: lookOf(item), framing: framingFor(item, shape.bounds, getProfile().profile.measurements.height), report: getReport(item), nest: [] }}
    />
  );
}
