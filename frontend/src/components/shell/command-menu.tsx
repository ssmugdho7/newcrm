"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@/platform/router";
import { AlertTriangle, CalendarPlus, CornerDownLeft, FilePenLine, FilePlus2, FileSignature, FolderPlus, Receipt, Search, UserPlus, type LucideIcon } from "lucide-react";
import { allows, isGroup, type Access, type NavEntry, type SettingSection } from "./nav";
import { useT } from "@/components/i18n-provider";

type Command = { id: string; label: string; group: string; href: string; icon: LucideIcon; keywords?: string };

export const openCommandMenuEvent = "crm:open-command-menu";

/** Ctrl/Cmd + K jump-to menu: pages the user can already see, quick create actions, and searches the list pages support. */
export function CommandMenu({ entries, sections, access }: { entries: NavEntry[]; sections: SettingSection[]; access: Access }) {
  const t = useT();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const commands = useMemo(() => {
    const term = query.trim();
    const pages: Command[] = entries.flatMap((entry) => (isGroup(entry) ? entry.links : [entry]).map((link) => ({ id: link.href, label: link.label, group: t("Go to"), href: link.href, icon: link.icon, keywords: isGroup(entry) ? entry.title : undefined })));
    // Listed once something is typed, so the first view stays short.
    const settings: Command[] = !term ? [] : sections.flatMap((section) => section.links.map((link) => ({ id: link.href, label: link.label, group: t("Settings"), href: link.href, icon: link.icon, keywords: `${section.title} ${link.description} ${link.keywords} ${t("Settings")}` })));
    const create: Command[] = [
      { id: "new-lead", label: t("New lead"), group: t("Create"), href: "/admin/leads/new", icon: UserPlus },
      { id: "new-appointment", label: t("Book an appointment"), group: t("Create"), href: "/admin/calendar/new", icon: CalendarPlus },
      ...(allows(access, "customers.manage") ? [{ id: "new-customer", label: t("New customer"), group: t("Create"), href: "/admin/customers/new", icon: UserPlus }] : []),
      ...(allows(access, "projects.manage") ? [{ id: "new-project", label: t("New project"), group: t("Create"), href: "/admin/projects/new", icon: FolderPlus }] : []),
      ...(allows(access, "sales.manage") ? [{ id: "new-contract", label: t("New contract"), group: t("Create"), href: "/admin/contracts/new", icon: FileSignature },
        { id: "new-proposal", label: t("New proposal"), group: t("Create"), href: "/admin/proposals/new", icon: FilePenLine },
        { id: "new-estimate", label: t("New estimate"), group: t("Create"), href: "/admin/sales/new?kind=estimate", icon: FilePlus2 },
        { id: "new-invoice", label: t("New invoice"), group: t("Create"), href: "/admin/sales/new?kind=invoice", icon: FilePlus2 },
        { id: "new-expense", label: t("Add an expense"), group: t("Create"), href: "/admin/expenses/new", icon: Receipt },
        { id: "overdue", label: t("Overdue invoices"), group: t("Go to"), href: "/admin/invoices?state=overdue", icon: AlertTriangle }] : []),
    ];
    const lower = term.toLowerCase();
    const matches = [...pages, ...settings, ...create].filter((command) => !lower || `${command.label} ${command.keywords ?? ""}`.toLowerCase().includes(lower));
    const searches: Command[] = term ? [
      { id: "search-leads", label: t("Search leads for “{term}”", { term }), group: t("Search"), href: `/admin/leads?${new URLSearchParams({ q: term })}`, icon: Search },
      ...(allows(access, "sales.view") ? [{ id: "search-contracts", label: t("Search contracts for “{term}”", { term }), group: t("Search"), href: `/admin/contracts?${new URLSearchParams({ q: term })}`, icon: Search },
        { id: "search-estimates", label: t("Search estimates for “{term}”", { term }), group: t("Search"), href: `/admin/estimates?${new URLSearchParams({ q: term })}`, icon: Search },
        { id: "search-invoices", label: t("Search invoices for “{term}”", { term }), group: t("Search"), href: `/admin/invoices?${new URLSearchParams({ q: term })}`, icon: Search }] : []),
      { id: "search-projects", label: t("Search projects for “{term}”", { term }), group: t("Search"), href: `/admin/projects?${new URLSearchParams({ q: term })}`, icon: Search },
      ...(allows(access, "customers.manage") ? [{ id: "search-customers", label: t("Search customers for “{term}”", { term }), group: t("Search"), href: `/admin/customers?${new URLSearchParams({ q: term })}`, icon: Search }] : []),
    ] : [];
    return [...matches, ...searches];
  }, [entries, sections, access, query, t]);

  useEffect(() => {
    function open() { setQuery(""); setIndex(0); dialog.current?.showModal(); }
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); open(); }
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener(openCommandMenuEvent, open);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(openCommandMenuEvent, open); };
  }, []);

  function run(command: Command | undefined, from: Element) {
    if (!command) return;
    from.closest("dialog")?.close();
    router.push(command.href);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") { event.preventDefault(); setIndex((value) => Math.min(value + 1, commands.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setIndex((value) => Math.max(value - 1, 0)); }
    else if (event.key === "Enter") { event.preventDefault(); run(commands[index], event.currentTarget); }
  }

  let lastGroup = "";
  return <dialog ref={dialog} className="command-dialog" aria-label={t("Search and jump to")} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <div className="command-input"><Search size={18} aria-hidden="true" />
      <input autoFocus value={query} onChange={(event) => { setQuery(event.target.value); setIndex(0); }} onKeyDown={onKeyDown}
        placeholder={t("Search or jump to…")} aria-label={t("Search or jump to")} role="combobox" aria-expanded="true" aria-controls="command-list"
        aria-activedescendant={commands[index] ? `command-${commands[index].id}` : undefined} maxLength={120} />
      <kbd>Esc</kbd>
    </div>
    <div className="command-list" id="command-list" role="listbox" aria-label={t("Results")}>
      {commands.length ? commands.map((command, position) => {
        const heading = command.group !== lastGroup ? command.group : null;
        lastGroup = command.group;
        const Icon = command.icon;
        return <div key={command.id}>
          {heading && <p className="command-group" role="presentation">{heading}</p>}
          <button type="button" id={`command-${command.id}`} role="option" aria-selected={position === index} className="command-item"
            onMouseMove={() => setIndex(position)} onClick={(event) => run(command, event.currentTarget)} tabIndex={-1}>
            <Icon size={17} aria-hidden="true" /><span>{t(command.label)}</span>
            {position === index && <CornerDownLeft size={14} aria-hidden="true" />}
          </button>
        </div>;
      }) : <p className="command-empty">{t("No matches. Try another word.")}</p>}
    </div>
    <div className="command-footer" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> {t("to move")}</span><span><kbd>↵</kbd> {t("to open")}</span><span><kbd>Esc</kbd> {t("to close")}</span></div>
  </dialog>;
}
