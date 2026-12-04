import Image from "next/image";
import type { CSSProperties } from "react";

export function AppearanceImage({ src, alt, className, style }: { src: string; alt: string; className?: string; style?: CSSProperties }) {
  return <Image src={src} alt={alt} className={className} fill unoptimized style={{ objectFit: "contain", ...style }} />;
}
