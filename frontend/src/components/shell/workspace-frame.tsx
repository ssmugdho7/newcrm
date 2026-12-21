"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { WorkspaceNav } from "@/components/workspace-nav";
import { CommandMenu, openCommandMenuEvent } from "./command-menu";
import { ThemeToggle } from "./theme-toggle";
import { currentPlace, navEntries, settingSections, type AddonLink } from "./nav";
import type { Permission } from "@/lib/crm";
import { sidebarCookie, type Theme } from "@/lib/theme";

const noop = () => () => {};
const macShortcut = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K");

type Props = {
  brand: ReactNode;
  timer?: ReactNode;
  user: { name: string; initials: string; role: string };
  isAdmin: boolean;
  permissions: Permission[];
  addons: AddonLink[];
  theme: Theme;
  initialCollapsed: boolean;
  signOut: () => Promise<void>;
  children: ReactNode;
};

/** Staff shell: collapsible sidebar (remembered per browser), a drawer on narrow screens, a sticky top bar and the command menu. */
export function WorkspaceFrame({ brand, user, isAdmin, permissions, addons, theme, initialCollapsed, signOut, timer, children }: Props) {
  const path = usePathname();
  const access = useMemo(() => ({ isAdmin, permissions }), [isAdmin, permissions]);
  const entries = useMemo(() => navEntries(access, addons), [access, addons]);
  const sections = useMemo(() => settingSections(access, addons), [access, addons]);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  // The drawer belongs to the page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const setOpen = (value: boolean) => setOpenOn(value ? path : null);
  const [scrolled, setScrolled] = useState(false);
  const shortcut = useSyncExternalStore(noop, macShortcut, () => "Ctrl K");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpenOn(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function collapse(value: boolean) {
    setCollapsed(value);
    document.cookie = `${sidebarCookie}=${value ? "1" : "0"}; path=/admin; max-age=31536000; samesite=lax`;
  }
  const openSearch = () => window.dispatchEvent(new Event(openCommandMenuEvent));
  const place = currentPlace(path, entries, sections);

  return <div className="workspace" data-collapsed={collapsed} data-open={open}>
    <aside className="sidebar" id="staff-sidebar" aria-label="Sidebar">
      <div className="sidebar-top">
        <Link href="/admin" aria-label="Smart Choice overview">{brand}</Link>
        <button type="button" className="icon-button sidebar-collapse" onClick={() => collapse(!collapsed)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} aria-controls="staff-sidebar">
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      <button type="button" className="sidebar-search" onClick={openSearch} aria-label="Search or jump to">
        <Search size={16} aria-hidden="true" /><span>Search</span><kbd>{shortcut}</kbd>
      </button>
      <WorkspaceNav entries={entries} collapsed={collapsed} currentHref={place?.setting ? "/admin/settings" : place?.link.href} currentGroup={place?.group?.id} onExpand={() => collapse(false)} />
      <div className="sidebar-footer">
        <Link href="/admin/profile" className="sidebar-profile" title="Your profile" aria-label={`Your profile: ${user.name}`}>
          <span className="avatar" aria-hidden="true">{user.initials}</span>
          <span className="sidebar-user"><strong>{user.name}</strong><small>{user.role}</small></span>
        </Link>
        <form action={signOut}>
          <button className="icon-button" title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
        </form>
      </div>
    </aside>
    <div className="sidebar-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
    <div className="workspace-body">
      <header className="topbar" data-scrolled={scrolled}>
        <button type="button" className="icon-button menu-button" onClick={() => setOpen(true)} aria-label="Open navigation" aria-expanded={open} aria-controls="staff-sidebar">
          <Menu size={20} />
        </button>
        <p className="topbar-title">{place?.setting ? <Link href="/admin/settings">Settings</Link> : <span>{place?.group?.title ?? "Staff workspace"}</span>}{place && <><ChevronRight size={14} aria-hidden="true" /><strong>{place.link.label}</strong></>}</p>
        <div className="topbar-actions">
          {timer}
          <button type="button" className="topbar-search" onClick={openSearch} aria-label="Search or jump to">
            <Search size={16} aria-hidden="true" /><span>Search or jump to…</span><kbd>{shortcut}</kbd>
          </button>
          <ThemeToggle initial={theme} />
        </div>
      </header>
      <main className="content" id="main-content">{children}</main>
    </div>
    <CommandMenu entries={entries} sections={sections} access={access} />
  </div>;
}
