"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Building2, Search, UserRound, X } from "lucide-react";
import { findParties, type Party } from "@/lib/agreement-actions";
import type { AgreementKind } from "@/lib/agreements";
import { useT } from "@/components/i18n-provider";

/** Type a few letters and choose the customer (or, for a proposal, a lead). Sent as "customer" or "lead". */
export function PartyPicker({ kind, value, onChange, locked = false, optional = false, error, find, words }: { kind: AgreementKind; value: Party | null; onChange: (party: Party | null) => void; locked?: boolean; optional?: boolean; error?: string; /** Another way to look people up than the contracts one. */ find?: (query: string) => Promise<Party[] | null>; /** Other words than "customer", and the name the choice is sent under. */ words?: { label: string; placeholder: string; name: string } }) {
  const t = useT();
  const id = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<Party[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || value) return;
    let live = true;
    const timer = window.setTimeout(async () => {
      const result = await (find ? find(query) : findParties(kind, query));
      if (!live) return;
      setFailed(result === null);
      setFound(result ?? []);
      setAt(0);
    }, query ? 220 : 0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [kind, query, open, value, find]);

  const choose = (party: Party | undefined) => { if (!party) return; onChange(party); setOpen(false); setQuery(""); };
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter") { event.preventDefault(); if (open) choose(found?.[at]); }
    else if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setAt((now) => Math.min(now + 1, (found?.length ?? 1) - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setAt((now) => Math.max(now - 1, 0)); }
    else if (event.key === "Escape") setOpen(false);
  }
  const label = words ? words.label : kind === "contract" ? t("Customer") : t("Customer or lead");
  return <div className="field party-picker">
    <label htmlFor={value ? undefined : id} id={`${id}-label`}>{label}{!optional && <> <span className="required-mark" aria-hidden="true">*</span></>}</label>
    {value ? <div className="party-chosen">{value.type === "lead" ? <UserRound size={16} aria-hidden="true" /> : <Building2 size={16} aria-hidden="true" />}<strong>{value.name}</strong>{value.type === "lead" && <span className="muted">{t("(lead)")}</span>}
      <input type="hidden" name={words?.name ?? value.type} value={value.id} />
      {!locked && <button type="button" className="icon-button" aria-label={t("Choose another")} title={t("Choose another")} onClick={() => { onChange(null); setOpen(true); window.setTimeout(() => input.current?.focus(), 0); }}><X size={16} aria-hidden="true" /></button>}</div>
      : <div className="party-search"><span className="search-field"><Search size={16} aria-hidden="true" />
        <input ref={input} id={id} value={query} autoComplete="off" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open && found?.[at] ? `${id}-${at}` : undefined} aria-invalid={error ? true : undefined}
          placeholder={words ? words.placeholder : kind === "contract" ? t("Search customers by name…") : t("Search customers and leads…")} maxLength={100}
          onFocus={() => setOpen(true)} onChange={(event) => { event.stopPropagation(); setQuery(event.target.value); setOpen(true); }} onKeyDown={onKeyDown} onBlur={() => window.setTimeout(() => setOpen(false), 150)} /></span>
        {open && <ul id={`${id}-list`} role="listbox" aria-labelledby={`${id}-label`} className="party-list panel">
          {found?.map((party, index) => <li key={`${party.type}-${party.id}`} id={`${id}-${index}`} role="option" aria-selected={index === at} onMouseEnter={() => setAt(index)} onMouseDown={(event) => { event.preventDefault(); choose(party); }}>
            {party.type === "lead" ? <UserRound size={15} aria-hidden="true" /> : <Building2 size={15} aria-hidden="true" />}{party.name}{party.type === "lead" && <span className="muted"> {t("(lead)")}</span>}</li>)}
          {(found === null || failed || !found.length) && <li className="muted" role="presentation">{found === null ? t("Loading…") : failed ? t("The list could not be loaded. Try again.") : words ? t("Nobody found. Try another name.") : t("No matching customers.")}</li>}
        </ul>}</div>}
    {error && <small className="field-error">{t(error)}</small>}
  </div>;
}
