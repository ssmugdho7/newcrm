"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BookmarkPlus, ListFilter, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui";
import { agreementBase, type AgreementKind } from "@/lib/agreements";
import { useT } from "@/components/i18n-provider";

type Saved = { name: string; query: string };
const changed = "crm-saved-filters";
const subscribe = (listen: () => void) => {
  window.addEventListener(changed, listen);
  window.addEventListener("storage", listen);
  return () => { window.removeEventListener(changed, listen); window.removeEventListener("storage", listen); };
};
const read = (key: string) => { try { return localStorage.getItem(key) ?? "[]"; } catch { return "[]"; } };
const parse = (raw: string): Saved[] => { try { const list: unknown = JSON.parse(raw); return Array.isArray(list) ? list.filter((item) => typeof item?.name === "string" && typeof item?.query === "string") : []; } catch { return []; } };

/** The Filters button, the filters this person saved, and the panel that opens under the buttons. */
export function FilterPanel({ kind, count, children }: { kind: AgreementKind; count: number; children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const search = useSearchParams();
  const key = `crm-filters-${kind}`;
  const saved = parse(useSyncExternalStore(subscribe, () => read(key), () => "[]"));
  const store = (list: Saved[]) => { try { localStorage.setItem(key, JSON.stringify(list.slice(0, 20))); } catch { /* private window */ } window.dispatchEvent(new Event(changed)); };
  const save = () => {
    const query = new URLSearchParams(search);
    query.delete("page");
    if (!name.trim() || !query.size) return;
    store([...saved.filter((item) => item.name !== name.trim()), { name: name.trim(), query: query.toString() }]);
    setName("");
  };
  return <>
    <Button type="button" className="filter-toggle" aria-expanded={open} aria-controls="contract-filters" onClick={() => setOpen(!open)}><ListFilter size={16} aria-hidden="true" />{t("Filters")}{count > 0 && <span className="count">{count}</span>}</Button>
    <div id="contract-filters" className="filter-sheet panel" hidden={!open}>
      {saved.length > 0 && <p className="saved-filters"><strong>{t("Saved filters")}</strong>{saved.map((item) => <span key={item.name} className="chip"><Link href={`${agreementBase[kind]}?${new URLSearchParams(item.query)}`}>{item.name}</Link>
        <IconButton type="button" aria-label={t("Remove the filter “{name}”", { name: item.name })} onClick={() => store(saved.filter((other) => other !== item))}><X size={13} aria-hidden="true" /></IconButton></span>)}</p>}
      {children}
      {count > 0 && <div className="save-filter"><label className="field"><span className="visually-hidden">{t("Name for these filters")}</span><input value={name} maxLength={40} placeholder={t("Name for these filters")} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") save(); }} /></label>
        <Button type="button" disabled={!name.trim()} onClick={save}><BookmarkPlus size={16} aria-hidden="true" />{t("Save filter")}</Button></div>}
    </div>
  </>;
}
