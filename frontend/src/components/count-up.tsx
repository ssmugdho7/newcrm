"use client";

import { useEffect, useRef } from "react";

/** Counts from 0 to the value once on mount. The real number is rendered first, so it is correct without JavaScript and for screen readers. */
export function CountUp({ value, duration = 900 }: { value: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || value <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      node.textContent = Math.round(value * eased).toLocaleString("en-US");
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); node.textContent = value.toLocaleString("en-US"); };
  }, [value, duration]);
  return <span ref={ref}>{value.toLocaleString("en-US")}</span>;
}
