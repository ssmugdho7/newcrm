"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActive, type NavGroup } from "./shell/nav";

export function WorkspaceNav({ groups, collapsed }: { groups: NavGroup[]; collapsed?: boolean }) {
  const path = usePathname();
  return <nav className="workspace-nav" aria-label="Staff navigation">
    {groups.map((group) => <div className={`workspace-nav-group${group.title === "Management" ? " management-nav" : ""}`} key={group.title}>
      <p className="nav-group-title">{group.title}</p>
      {group.links.map(({ href, label, icon: Icon }) => {
        const active = isActive(path, href);
        return <Link key={href} href={href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}
          title={collapsed ? label : undefined} aria-label={collapsed ? label : undefined}>
          <Icon size={18} aria-hidden="true" /> <span className="nav-label">{label}</span>
        </Link>;
      })}
    </div>)}
  </nav>;
}
