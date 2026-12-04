"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, ClipboardList, FileText, Files, FolderOpen, Headphones, LayoutDashboard, Link2, Palette, Puzzle, Server, Trash2, UsersRound, type LucideIcon } from "lucide-react";

type NavLink = { href: string; label: string; icon: LucideIcon };
type AddonLink = Omit<NavLink, "icon">;

const workspaceLinks: NavLink[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/leads", label: "Leads", icon: UsersRound },
  { href: "/admin/projects", label: "Projects", icon: FolderOpen },
  { href: "/admin/tasks", label: "Tasks", icon: ClipboardList },
  { href: "/admin/support", label: "Support", icon: Headphones },
];

const managementLinks: NavLink[] = [
  { href: "/admin/customers", label: "Customers", icon: Building2 },
  { href: "/admin/sales", label: "Sales", icon: FileText },
  { href: "/admin/files", label: "Files", icon: Files },
  { href: "/admin/addons", label: "Add-ons", icon: Puzzle },
  { href: "/admin/appearance", label: "Appearance", icon: Palette },
  { href: "/admin/trash", label: "Trash", icon: Trash2 },
];

export function WorkspaceNav({ isAdmin, addons }: { isAdmin: boolean; addons: AddonLink[] }) {
  const path = usePathname();
  function renderLinks(links: NavLink[]) {
    return links.map(({ href, label, icon: Icon }) => {
      const active = path === href || (href !== "/admin" && path.startsWith(href + "/"));
      return <Link key={href} href={href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
        <Icon size={18} /> {label}
      </Link>;
    });
  }
  return <nav className="workspace-nav" aria-label="Staff navigation">
    <div className="workspace-nav-group">{renderLinks(workspaceLinks)}
      {renderLinks(addons.filter((link) => link.href !== "/admin/hosting").map((link) => ({ ...link, icon: Link2 })))}</div>
    {isAdmin && <div className="workspace-nav-group management-nav">{renderLinks([...managementLinks, ...addons.filter((link) => link.href === "/admin/hosting").map((link) => ({ ...link, icon: Server }))])}</div>}
  </nav>;
}
