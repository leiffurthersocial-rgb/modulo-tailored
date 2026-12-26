import type { Category, Fabric } from "../data/schema";
import type { Drape } from "./sim";

export interface FabricLook {
  roughness: number;
  sheen: number;
  /** woven/knit surface drawn into the normal map */
  weave: "jersey" | "rib" | "knit" | "plain" | "twill" | "smooth" | "fleece";
  /** size of one weave repeat in cm */
  repeat: number;
  /** strength of the surface relief */
  relief: number;
  clearcoat?: number;
}

const D = (stretch: number, compress: number, bend: number, thickness: number, friction = 0.4): Drape => ({ stretch, compress, bend, thickness, friction });

export const FABRIC: Record<Fabric, { drape: Drape; look: FabricLook }> = {
  jersey: { drape: D(0.8, 0.4, 0.02, 0.45), look: { roughness: 0.92, sheen: 0.25, weave: "jersey", repeat: 0.5, relief: 0.25 } },
  "heavy-jersey": { drape: D(0.9, 0.55, 0.07, 0.55), look: { roughness: 0.93, sheen: 0.25, weave: "jersey", repeat: 0.6, relief: 0.35 } },
  "rib-knit": { drape: D(0.7, 0.4, 0.05, 0.55), look: { roughness: 0.95, sheen: 0.4, weave: "rib", repeat: 1, relief: 0.9 } },
  "wool-knit": { drape: D(0.75, 0.5, 0.1, 0.75, 0.55), look: { roughness: 1, sheen: 0.7, weave: "knit", repeat: 1.1, relief: 0.9 } },
  fleece: { drape: D(0.9, 0.6, 0.16, 0.85, 0.5), look: { roughness: 1, sheen: 0.5, weave: "fleece", repeat: 1.2, relief: 0.3 } },
  poplin: { drape: D(1, 0.75, 0.07, 0.45), look: { roughness: 0.8, sheen: 0.15, weave: "plain", repeat: 0.35, relief: 0.2 } },
  oxford: { drape: D(1, 0.8, 0.12, 0.5), look: { roughness: 0.88, sheen: 0.2, weave: "plain", repeat: 0.6, relief: 0.45 } },
  linen: { drape: D(1, 0.8, 0.06, 0.5), look: { roughness: 0.92, sheen: 0.15, weave: "plain", repeat: 0.8, relief: 0.6 } },
  twill: { drape: D(1, 0.85, 0.18, 0.55), look: { roughness: 0.86, sheen: 0.15, weave: "twill", repeat: 0.5, relief: 0.4 } },
  denim: { drape: D(1, 0.9, 0.28, 0.6), look: { roughness: 0.9, sheen: 0.1, weave: "twill", repeat: 0.6, relief: 0.7 } },
  wool: { drape: D(1, 0.8, 0.16, 0.8, 0.5), look: { roughness: 0.96, sheen: 0.55, weave: "twill", repeat: 0.7, relief: 0.35 } },
  nylon: { drape: D(1, 0.7, 0.14, 0.7, 0.25), look: { roughness: 0.5, sheen: 0.1, weave: "smooth", repeat: 1, relief: 0.1 } },
  leather: { drape: D(1, 0.95, 0.4, 0.8, 0.45), look: { roughness: 0.42, sheen: 0, weave: "smooth", repeat: 1, relief: 0.1, clearcoat: 0.25 } },
  satin: { drape: D(1, 0.6, 0.008, 0.4, 0.2), look: { roughness: 0.32, sheen: 0.5, weave: "smooth", repeat: 1, relief: 0.05 } },
  viscose: { drape: D(0.95, 0.5, 0.012, 0.42, 0.3), look: { roughness: 0.75, sheen: 0.2, weave: "plain", repeat: 0.3, relief: 0.15 } },
};

/** Outerwear is lined and interlined, so it stands further off the body and folds less. */
export function drapeFor(fabric: Fabric, category: Category): Drape {
  const d = { ...FABRIC[fabric].drape };
  if (category === "coat") { d.thickness += 0.5; d.bend = Math.min(0.5, d.bend + 0.18); d.compress = Math.max(d.compress, 0.8); }
  if (category === "jacket") { d.thickness += 0.3; d.bend = Math.min(0.5, d.bend + 0.12); d.compress = Math.max(d.compress, 0.8); }
  return d;
}
