import { HEAT, HEAT_NAMES } from "@/lib/fit/colors";
import { VERDICTS, zoneSentence, type SizeFit, type Zone } from "@/lib/fit/engine";

const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(Number.isInteger(x) ? 0 : 1)}`;

/** Marker on the five-step scale from too tight to too loose. */
function Gauge({ zone }: { zone: Zone }) {
  const x = ((Math.max(-2.3, Math.min(2.3, zone.level)) + 2.5) / 5) * 100;
  return (
    <div className="relative flex h-2.5 gap-px" aria-hidden>
      {VERDICTS.map((v) => <span key={v} className="h-full flex-1 first:rounded-l-full last:rounded-r-full" style={{ background: HEAT[v] }} />)}
      <span className="absolute -top-1 h-[18px] w-[7px] -translate-x-1/2 rounded-full border-2 border-chalk bg-ink transition-[left] duration-500" style={{ left: `${x}%` }} />
    </div>
  );
}

export function FitZones({ fit }: { fit: SizeFit }) {
  return (
    <ul className="space-y-5">
      {fit.zones.map((z) => (
        <li key={z.id}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <span><span className="font-semibold">{z.name}</span> <span>{z.label}</span></span>
            <span className="figure text-right text-sm text-thread">
              <span className="sr-only">{zoneSentence(z)} </span>
              {z.garment} on {z.body} cm <span className="ml-1 inline-block min-w-12 font-semibold text-ink">{signed(z.diff)}{z.estimated && <span title="Estimated, not published by the shop"> est.</span>}</span>
            </span>
          </div>
          <Gauge zone={z} />
        </li>
      ))}
    </ul>
  );
}

export function HeatLegend({ className = "" }: { className?: string }) {
  return (
    <ul className={`flex flex-wrap gap-x-4 gap-y-1 text-sm ${className}`}>
      {VERDICTS.map((v) => (
        <li key={v} className="flex items-center gap-1.5"><span className="size-3 rounded-full ring-1 ring-ink/30" style={{ background: HEAT[v] }} />{HEAT_NAMES[v]}</li>
      ))}
    </ul>
  );
}
