"use client";
import { useInsertionEffect, type CSSProperties, type ReactNode } from "react";
import type { Theme } from "@/lib/theme";

/** Gives the whole document the company's colors, icon and name, before anything is drawn. */
export function PageLook({ style, theme, site, icon, children }: { style: CSSProperties; theme: Theme; site: string; icon: string | null; children: ReactNode }) {
  const look = JSON.stringify(style);
  useInsertionEffect(() => {
    const page = document.documentElement;
    for (const [name, value] of Object.entries(JSON.parse(look) as Record<string, string>)) page.style.setProperty(name, value);
    if (theme === "system") delete page.dataset.theme; else page.dataset.theme = theme;
    page.dataset.site = site;
    for (const rel of ["icon", "apple-touch-icon"]) {
      let link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
      if (!icon) { link?.remove(); continue; }
      if (!link) { link = document.createElement("link"); link.rel = rel; document.head.append(link); }
      link.href = icon;
    }
  }, [look, theme, site, icon]);
  return children;
}
