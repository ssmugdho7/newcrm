"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/platform/link";
import { ChevronDown } from "lucide-react";
import { isGroup, settingsLink, type NavEntry, type NavLink } from "./shell/nav";
import { useT } from "@/components/i18n-provider";

/** The parent holding the current page starts open; opening or closing one by hand is remembered while you move around. */
export function WorkspaceNav({ entries, collapsed, currentHref, currentGroup, onExpand }: { entries: NavEntry[]; collapsed?: boolean; currentHref?: string; currentGroup?: string; onExpand: () => void }) {
  const t = useT();
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const scroller = useRef<HTMLDivElement>(null);

  // Brings the current page's link into view inside the sidebar, without moving the page itself.
  useEffect(() => {
    const box = scroller.current;
    const link = box?.querySelector("[aria-current=page]")?.getBoundingClientRect();
    if (!box || !link) return;
    const view = box.getBoundingClientRect();
    if (link.bottom > view.bottom) box.scrollTop += link.bottom - view.bottom + 8;
    else if (link.top < view.top) box.scrollTop -= view.top - link.top + 8;
  }, [currentHref]);

  function item({ href, label, icon: Icon }: NavLink) {
    const active = href === currentHref;
    return <Link key={href} href={href} ahead className={active ? "active" : ""} aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined} aria-label={collapsed ? label : undefined}>
      <Icon size={18} aria-hidden="true" /> <span className="nav-label">{label}</span>
    </Link>;
  }

  return <nav className="workspace-nav" aria-label={t("Staff navigation")}>
    <div className="nav-scroll" ref={scroller}>{entries.map((entry) => {
      if (!isGroup(entry)) return entry.href === settingsLink.href ? null : item(entry);
      const { id, title, icon: Icon, links } = entry;
      const open = chosen[id] ?? id === currentGroup;
      function toggle() {
        // The narrow rail has no room for the links, so it widens first. The phone drawer is always full width.
        const rail = collapsed && window.matchMedia("(min-width: 901px)").matches;
        if (rail) onExpand();
        setChosen((value) => ({ ...value, [id]: rail || !open }));
      }
      return <div className="nav-parent" key={id} data-open={open}>
        <button type="button" onClick={toggle} aria-expanded={open && !collapsed} aria-controls={`nav-${id}`} className={id === currentGroup ? "current" : ""}
          title={collapsed ? title : undefined} aria-label={collapsed ? title : undefined}>
          <Icon size={18} aria-hidden="true" /> <span className="nav-label">{title}</span>
          <ChevronDown size={15} className="nav-chevron" aria-hidden="true" />
        </button>
        <div className="nav-children" id={`nav-${id}`} hidden={!open}>{links.map(item)}</div>
      </div>;
    })}</div>
    {item({ ...settingsLink, label: t(settingsLink.label) })}
  </nav>;
}
