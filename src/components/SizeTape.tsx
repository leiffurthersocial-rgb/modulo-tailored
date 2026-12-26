"use client";

/** Sizes on a strip of measuring tape. The letters widen from the smallest size to the largest. */
export function SizeTape({ sizes, active, recommended, onPick, name }: { sizes: string[]; active: number; recommended: string; onPick: (i: number) => void; name: string }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex overflow-x-auto bg-tape [scrollbar-width:none]">
      {sizes.map((s, i) => {
        const stretch = sizes.length > 1 ? 70 + ((sizes.length > 6 ? 30 : 55) * i) / (sizes.length - 1) : 100;
        const on = i === active;
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={on}
            data-size={s}
            tabIndex={on ? 0 : -1}
            onClick={() => onPick(i)}
            onKeyDown={(e) => {
              const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
              if (!d) return;
              e.preventDefault();
              const n = (i + d + sizes.length) % sizes.length;
              onPick(n);
              (e.currentTarget.parentElement?.children[n] as HTMLElement | undefined)?.focus();
            }}
            className={`relative flex-1 pb-2.5 pt-5 text-center ${sizes.length > 6 ? "min-w-12 px-0.5 text-xl sm:text-2xl" : "min-w-14 px-2 text-2xl"} font-bold leading-none ${on ? "bg-ink text-tape" : ""}`}
            style={{ fontStretch: `${stretch}%` }}
          >
            <span aria-hidden className="absolute inset-x-0 top-0 h-3" style={{ background: "repeating-linear-gradient(90deg, currentColor 0 1px, transparent 1px 12.5%)", clipPath: "polygon(0 0, 100% 0, 100% 50%, 1.5px 50%, 1.5px 100%, 0 100%)" }} />
            {s}
            <span className="mt-1.5 block h-3 whitespace-nowrap text-xs font-medium leading-none" style={{ fontStretch: "100%" }}>{s === recommended ? "your size" : ""}</span>
          </button>
        );
      })}
    </div>
  );
}
