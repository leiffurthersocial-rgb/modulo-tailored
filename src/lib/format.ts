import type { Item } from "./data/schema";
import type { Confidence } from "./fit/engine";

export const formatPrice = (p: Item["price"]) => (p ? new Intl.NumberFormat("en-CH", { style: "currency", currency: p.currency }).format(p.amount) : null);
export const CONFIDENCE: Record<Confidence, string> = { high: "High confidence.", medium: "Medium confidence.", low: "Low confidence, treat this as a guess." };
