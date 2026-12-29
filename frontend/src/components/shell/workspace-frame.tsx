"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "@/platform/link";
import { usePathname } from "@/platform/router";
import { ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { WorkspaceNav } from "@/components/workspace-nav";
import { CommandMenu, openCommandMenuEvent } from "./command-menu";
import { ThemeToggle } from "./theme-toggle";
import { PageName } from "./page-waiting";
import { currentPlace, navEntries, settingSections, type AddonLink } from "./nav";
import { useT } from "@/components/i18n-provider";
import type { Permission } from "@/lib/crm";
import type { Locale } from "@/lib/i18n";
import { sidebarCookie, type Theme } from "@/lib/theme";

const noop = () => () => {};
const macShortcut = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K");

type Props = {
  brand: ReactNode;
  timer?: ReactNode;
  locale: Locale;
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
export function WorkspaceFrame({ brand, locale, user, isAdmin, permissions, addons, theme, initialCollapsed, signOut, timer, children }: Props) {
  const t = useT();
  const path = usePathname();
  const access = useMemo(() => ({ isAdmin, permissions }), [isAdmin, permissions]);
  const entries = useMemo(() => navEntries(access, addons, t), [access, addons, t]);
  const sections = useMemo(() => settingSections(access, addons, t), [access, addons, t]);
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

  return <div className="workspace" lang={locale} data-collapsed={collapsed} data-open={open}>
    <aside className="sidebar" id="staff-sidebar" aria-label={t("Sidebar")}>
      <div className="sidebar-top">
        <Link href="/admin" aria-label={t("Smart Choice overview")}>{brand}</Link>
        <button type="button" className="icon-button sidebar-collapse" onClick={() => collapse(!collapsed)}
          aria-label={collapsed ? t("Expand sidebar") : t("Collapse sidebar")} aria-expanded={!collapsed} aria-controls="staff-sidebar">
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      <button type="button" className="sidebar-search" onClick={openSearch} aria-label={t("Search or jump to")}>
        <Search size={16} aria-hidden="true" /><span>{t("Search")}</span><kbd>{shortcut}</kbd>
      </button>
      <WorkspaceNav entries={entries} collapsed={collapsed} currentHref={place?.setting ? "/admin/settings" : place?.link.href} currentGroup={place?.group?.id} onExpand={() => collapse(false)} />
      <div className="sidebar-footer">
        <Link href="/admin/profile" className="sidebar-profile" title={t("Your profile")} aria-label={t("Your profile: {name}", { name: user.name })}>
          <span className="avatar" aria-hidden="true">{user.initials}</span>
          <span className="sidebar-user"><strong>{user.name}</strong><small>{user.role}</small></span>
        </Link>
        <form action={signOut}>
          <button className="icon-button" title={t("Sign out")} aria-label={t("Sign out")}><LogOut size={17} /></button>
        </form>
      </div>
    </aside>
    <div className="sidebar-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
    <div className="workspace-body">
      <header className="topbar" data-scrolled={scrolled}>
        <button type="button" className="icon-button menu-button" onClick={() => setOpen(true)} aria-label={t("Open navigation")} aria-expanded={open} aria-controls="staff-sidebar">
          <Menu size={20} />
        </button>
        <p className="topbar-title">{place?.setting ? <Link href="/admin/settings">{t("Settings")}</Link> : <span>{place?.group?.title ?? t("Staff workspace")}</span>}{place && <><ChevronRight size={14} aria-hidden="true" /><strong>{t(place.link.label)}</strong></>}</p>
        <div className="topbar-actions">
          {timer}
          <button type="button" className="topbar-search" onClick={openSearch} aria-label={t("Search or jump to")}>
            <Search size={16} aria-hidden="true" /><span>{t("Search or jump to…")}</span><kbd>{shortcut}</kbd>
          </button>
          <ThemeToggle initial={theme} />
        </div>
      </header>
      <main className="content" id="main-content"><PageName value={place && place.link.href === path ? t(place.link.label) : ""}>{children}</PageName></main>
    </div>
    <CommandMenu entries={entries} sections={sections} access={access} />
  </div>;
}
