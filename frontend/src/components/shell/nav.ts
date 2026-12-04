import { Building2, ClipboardList, FileText, Files, FolderOpen, Headphones, LayoutDashboard, Link2, Palette, Puzzle, Server, Trash2, UsersRound, type LucideIcon } from "lucide-react";

export type NavLink = { href: string; label: string; icon: LucideIcon };
export type AddonLink = { href: string; label: string };
export type NavGroup = { title: string; links: NavLink[] };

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

/** Same visibility as before the redesign: management links are for administrators only; the hosting add-on sits with management. */
export function navGroups(isAdmin: boolean, addons: AddonLink[]): NavGroup[] {
  const hosting = addons.filter((link) => link.href === "/admin/hosting").map((link) => ({ ...link, icon: Server }));
  const others = addons.filter((link) => link.href !== "/admin/hosting").map((link) => ({ ...link, icon: Link2 }));
  const groups: NavGroup[] = [{ title: "Workspace", links: [...workspaceLinks, ...others] }];
  if (isAdmin) groups.push({ title: "Management", links: [...managementLinks, ...hosting] });
  return groups;
}

export function isActive(path: string, href: string) {
  return path === href || (href !== "/admin" && path.startsWith(href + "/"));
}

export function currentLink(path: string, groups: NavGroup[]) {
  return groups.flatMap((group) => group.links).filter((link) => isActive(path, link.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
