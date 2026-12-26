import type { GarmentLook } from "@/components/studio/details";
import type { Item } from "../data/schema";
import { isRibbed, kindOf } from "../fit/garment";
import { closureOf, necklineOf } from "./assemble";
import { FABRIC } from "./fabrics";

export function lookOf(item: Item): GarmentLook {
  const pockets = item.details.pockets ?? ({ jeans: "jeans", trousers: "slant", shorts: "slant", jacket: "slant", coat: "slant", hoodie: "kangaroo" } as Partial<Record<Item["category"], GarmentLook["pockets"]>>)[item.category] ?? "none";
  return {
    category: item.category,
    hex: item.color.hex,
    secondary: item.color.secondary,
    pattern: item.pattern,
    fabric: item.fabric.kind,
    look: FABRIC[item.fabric.kind].look,
    neckline: necklineOf(item),
    closure: closureOf(item),
    ribbed: isRibbed(item),
    pockets,
  };
}

export interface Framing { bottom: number; top: number; /** top of the head */ headTop: number }
/** Which part of the body to show for a garment. */
export function framingFor(item: Item, bounds: { bottom: number; top: number }, height: number): Framing {
  const k = kindOf(item.category);
  if (k === "bottom" || k === "skirt") return { bottom: Math.max(-4, bounds.bottom - 14), top: Math.min(height + 4, bounds.top + 34), headTop: height };
  return { bottom: Math.max(-4, bounds.bottom - 9), top: height + 4, headTop: height };
}
