"use client";

import { cx } from "@stroybazaar/ui";
import { Children, useEffect, useState } from "react";

/** The "Sponsored" label every sponsored slide, banner and product carries. */
export function SponsoredLabel({ label, className }: { label: string; className?: string }) {
  return <span className={cx("inline-block rounded bg-stone-900/70 px-1.5 py-0.5 text-[11px] font-medium tracking-wide text-white uppercase", className)}>{label}</span>;
}

/**
 * Slides that rotate every 6 seconds, pause while the pointer is over them, and have dots to pick one.
 * A single slide just shows. `slideLabel` names a dot, with `{n}` for its number.
 */
export function SponsoredCarousel({ children, slideLabel, className }: { children: React.ReactNode; slideLabel: string; className?: string }) {
  const slides = Children.toArray(children);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;

  useEffect(() => {
    if (count < 2 || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), 6000);
    return () => clearInterval(timer);
  }, [count, paused]);

  if (count === 0) return null;
  return (
    <div className={cx("relative overflow-hidden rounded-2xl", className)} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      {slides.map((slide, i) => (
        <div key={i} hidden={i !== index % count} aria-hidden={i !== index % count}>
          {slide}
        </div>
      ))}
      {count > 1 && (
        <div className="absolute right-4 bottom-3 flex gap-1.5">
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={slideLabel.replace("{n}", String(i + 1))}
              aria-current={i === index % count}
              onClick={() => setIndex(i)}
              className={cx("h-2 w-2 rounded-full", i === index % count ? "bg-white" : "bg-white/40 hover:bg-white/70")}
            />
          ))}
        </div>
      )}
    </div>
  );
}
