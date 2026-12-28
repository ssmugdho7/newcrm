"use client";

import Link from "@/platform/link";
import { usePathname } from "@/platform/router";
import { CircleHelp, FileSignature, FileText, Files, FolderOpen, Headphones, ShoppingBag } from "lucide-react";
import { useT } from "@/components/i18n-provider";

const links = [
  { href: "/portal", label: "Projects", icon: FolderOpen },
  { href: "/portal/documents", label: "Documents", icon: FileText },
  { href: "/portal/agreements", label: "Agreements", icon: FileSignature },
  { href: "/portal/files", label: "Files", icon: Files },
  { href: "/portal/support", label: "Support", icon: Headphones },
  { href: "/portal/store", label: "Order services", icon: ShoppingBag },
  { href: "/portal/help", label: "Help", icon: CircleHelp },
] as const;
export type PortalLink = (typeof links)[number]["href"];

function active(path: string, href: string) {
  return href === "/portal" ? path === "/portal" || path.startsWith("/portal/projects") : path === href || path.startsWith(href + "/");
}

/** Pill tabs (only the areas this contact may open) in the header on wide screens; the same links as a bottom tab bar on phones. */
export function PortalNav({ variant, allowed }: { variant: "header" | "tabbar"; allowed: PortalLink[] }) {
  const path = usePathname();
  const t = useT();
  return <nav className={variant === "header" ? "portal-nav" : "portal-tabbar"} aria-label={variant === "header" ? t("Customer navigation") : t("Customer navigation (mobile)")}>
    {/* On phones Help sits in the header instead, so the tab bar keeps room for full labels. */}
    {links.filter(({ href }) => allowed.includes(href) && (variant === "header" || (href !== "/portal/help" && (href !== "/portal/store" || allowed.length <= 6)))).map(({ href, label, icon: Icon }) => {
      const isActive = active(path, href);
      return <Link key={href} href={href} className={isActive ? "active" : undefined} aria-current={isActive ? "page" : undefined}>
        <Icon size={variant === "header" ? 16 : 20} aria-hidden="true" />{t(label)}
      </Link>;
    })}
  </nav>;
}
