"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Check, Search, Tags, X } from "lucide-react";
import { Button } from "@/components/ui";
import { searchPriceList } from "@/lib/price-list-actions";
import type { PriceGroup, PriceItem } from "@/lib/price-list";
import { usd } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

/**
 * "Add from price list" on the estimate and invoice editor. Each choice adds a new line with the
 * item's text and price, which staff can still change; the dialog stays open to add several.
 */
export function PriceListPicker({ onAdd, room }: { onAdd: (item: PriceItem) => void; room: number }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" size="compact" disabled={room <= 0} onClick={() => setOpen(true)}><Tags size={15} aria-hidden="true" />{t("Add from price list")}</Button>
    {/* Rendered at the end of the page, so its search box never submits the document form. */}
    {open && createPortal(<PickerDialog onClose={() => setOpen(false)} onAdd={onAdd} room={room} />, document.body)}
  </>;
}

function PickerDialog({ onClose, onAdd, room }: { onClose: () => void; onAdd: (item: PriceItem) => void; room: number }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<number | null>(null);
  const [items, setItems] = useState<PriceItem[]>([]);
  const [groups, setGroups] = useState<PriceGroup[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<number[]>([]);
  const [pending, start] = useTransition();
  const left = room - added.length;

  useEffect(() => {
    const instance = dialog.current;
    if (instance && !instance.open) instance.showModal();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => start(async () => {
      const result = await searchPriceList(query, group);
      if ("error" in result) { setError(result.error); return; }
      setError(null);
      setItems(result.data);
      setGroups(result.groups);
      setTotal(result.meta.total);
    }), query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [query, group]);

  return <dialog ref={dialog} className="saved-reply-dialog panel" aria-labelledby={titleId} onClose={onClose}>
    <div className="saved-reply-head">
      <h2 id={titleId}>{t("Add from price list")}</h2>
      <button type="button" className="icon-button" aria-label={t("Close")} onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /></button>
    </div>
    <div className="price-picker-filters">
      <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search the price list")}</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search the price list")} maxLength={100} autoFocus
          onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>
      <label className="field"><span className="visually-hidden">{t("Group")}</span>
        <select value={group ?? ""} onChange={(event) => setGroup(event.target.value === "" ? null : Number(event.target.value))}>
          <option value="">{t("All groups")}</option>
          {groups.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          <option value="0">{t("No group")}</option>
        </select></label>
    </div>
    <p className="muted saved-reply-count" role="status">{error ?? (total === null ? t("Loading…") : `${total} ${total === 1 ? t("item") : t("items")}${total > items.length ? `, ${t("showing the first {count}. Search to narrow it down", { count: items.length })}` : ""}.`)}
      {added.length > 0 && <> {t("{count} added.", { count: added.length })}</>}</p>
    <ul className="saved-reply-results" aria-busy={pending || undefined}>
      {items.map((item) => {
        const isAdded = added.includes(item.id);
        return <li key={item.id}><div className="saved-reply-row">
          <div className="price-picker-text">
            <strong>{item.description}</strong>
            {item.long_description && <span>{item.long_description}</span>}
            <small>{usd(item.rate_cents)}{item.unit && <> / {item.unit}</>}{item.group && <> · {item.group.name}</>}</small>
          </div>
          <Button type="button" size="compact" variant={isAdded ? "secondary" : "primary"} disabled={left <= 0 && !isAdded}
            aria-label={t("Add “{description}”", { description: item.description })} onClick={() => { onAdd(item); setAdded([...added, item.id]); }}>
            {isAdded ? <><Check size={14} aria-hidden="true" />{t("Add again")}</> : t("Add")}</Button>
        </div></li>;
      })}
    </ul>
    {left <= 0 && <p className="notice info">{t("A document holds up to 40 lines.")}</p>}
    <div className="form-actions"><Button type="button" variant="primary" onClick={() => dialog.current?.close()}>{t("Done")}</Button></div>
  </dialog>;
}
