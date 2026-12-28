import type { CSSProperties } from "react";

/** Fills the box around it, whole and in its own proportions. */
export function AppearanceImage({ src, alt, className, style }: { src: string; alt: string; className?: string; style?: CSSProperties }) {
  return <img src={src} alt={alt} className={className} decoding="async" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", color: "transparent", ...style }} />;
}
