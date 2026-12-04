"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, Files, FolderOpen, Headphones } from "lucide-react";

const links = [
  { href: "/portal", label: "Projects", icon: FolderOpen },
  { href: "/portal/documents", label: "Documents", icon: FileText },
  { href: "/portal/files", label: "Files", icon: Files },
  { href: "/portal/support", label: "Support", icon: Headphones },
];

function active(path: string, href: string) {
  return href === "/portal" ? path === "/portal" || path.startsWith("/portal/projects") : path === href || path.startsWith(href + "/");
}

/** Pill tabs in the header on wide screens; the same links as a bottom tab bar on phones. */
export function PortalNav({ variant }: { variant: "header" | "tabbar" }) {
  const path = usePathname();
  return <nav className={variant === "header" ? "portal-nav" : "portal-tabbar"} aria-label={variant === "header" ? "Customer navigation" : "Customer navigation (mobile)"}>
    {links.map(({ href, label, icon: Icon }) => {
      const isActive = active(path, href);
      return <Link key={href} href={href} className={isActive ? "active" : undefined} aria-current={isActive ? "page" : undefined}>
        <Icon size={variant === "header" ? 16 : 20} aria-hidden="true" />{label}
      </Link>;
    })}
  </nav>;
}
