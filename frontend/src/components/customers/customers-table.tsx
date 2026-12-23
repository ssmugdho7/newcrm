"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ListChecks } from "lucide-react";
import { ActiveSwitch } from "./active-switch";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { ListTable, type ListColumn } from "@/components/list-table";
import { Menu } from "@/components/menu";
import { Button } from "@/components/ui";
import { formatDate } from "@/lib/crm";
import { changeCustomers, deleteCustomers, type CustomerActionState } from "@/lib/customer-actions";
import { customerKinds, customerParams, whatsappHref, type CustomerFields, type CustomerFilters, type CustomerRow } from "@/lib/customer-list";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { formatDay, usd } from "@/lib/sales";

type Group = { id: number; name: string };
type Props = { rows: CustomerRow[]; fields: CustomerFields; groups: Group[]; meta: ListMeta; per: number; filters: CustomerFilters; prefs: ListPrefs; sales: boolean; search: ReactNode; empty: ReactNode };
type Asking = { what: "delete" | "groups"; rows: CustomerRow[]; clear?: () => void };
const base = "/admin/customers";
const dash = <span className="muted">—</span>;

/** The legacy columns, in the legacy order. */
export function CustomersTable({ rows, fields, groups, meta, per, filters, prefs, sales, search, empty }: Props) {
  const t = useT();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [notice, setNotice] = useState("");
  const names = (list?: Group[]) => list?.length ? list.map(({ name }) => name).join(", ") : dash;
  const money = (cents?: number) => cents === undefined ? dash : usd(cents);
  const columns: ListColumn<CustomerRow>[] = [
    { id: "contact", label: t("Primary contact"), cell: (row) => row.primary_contact ? <Link href={`${base}/${row.id}/contacts/${row.primary_contact.id}`}>{row.primary_contact.name}</Link> : dash },
    { id: "email", label: t("Primary email"), cell: (row) => row.primary_contact?.email ? <a href={`mailto:${row.primary_contact.email}`}>{row.primary_contact.email}</a> : dash },
    { id: "phone", label: t("Phone"), sort: "phone", cell: (row) => <PhoneLinks phone={row.phone ?? row.primary_contact?.phone} /> },
    { id: "active", label: t("Active"), cell: (row) => <ActiveSwitch id={row.id} name={row.name} active={row.active} /> },
    { id: "groups", label: t("Groups"), cell: (row) => row.groups?.length ? <span className="pill-row">{row.groups.map((group) => <Link key={group.id} className="pill" href={`${base}?group=${group.id}`}>{group.name}</Link>)}</span> : dash },
    { id: "created_at", label: t("Date created"), sort: "created_at", cell: (row) => row.created_at ? <span className="nowrap">{formatDate(row.created_at, t.locale)}</span> : dash },
    ...(sales ? [
      { id: "balance", label: t("Balance due"), sort: "balance", numeric: true, cell: (row: CustomerRow) => row.balance_cents ? <Link href={`${base}/${row.id}?tab=invoices`}>{usd(row.balance_cents)}</Link> : money(row.balance_cents) },
      { id: "billed", label: t("Billed"), sort: "billed", numeric: true, extra: true, cell: (row: CustomerRow) => money(row.billed_cents) },
    ] : []),
    { id: "managers", label: t("Account managers"), extra: true, cell: (row) => names(row.managers) },
    { id: "tags", label: t("Tags"), extra: true, cell: (row) => row.tags?.length ? <span className="pill-row">{row.tags.map((tag) => <Link key={tag} className="pill" href={`${base}?tag=${encodeURIComponent(tag)}`}>{tag}</Link>)}</span> : dash },
    { id: "billing", label: t("Billing address"), extra: true, cell: (row) => row.billing_address ?? dash },
    { id: "service", label: t("Service address"), extra: true, cell: (row) => row.service_address ?? dash },
    // The company's own fields can be added to the legacy columns.
    ...fields.map((field): ListColumn<CustomerRow> => ({ id: `field_${field.id}`, label: field.name, extra: true, cell: (row) => { const value = row.fields?.[field.id]; return value ? field.type === "date" ? formatDay(value, undefined, t.locale) : value.replaceAll("\n", ", ").slice(0, 160) : dash; } })),
  ];
  const apply = async (chosen: CustomerRow[], action: "activate" | "deactivate", clear: () => void) => {
    const result = await changeCustomers(chosen.map(({ id }) => id), action, {}, null);
    setNotice(result.message ?? "");
    if (result.saved) clear();
  };
  const params = customerParams(filters).toString();
  return <>
    {notice && <p className="notice error" role="alert">{t(notice)}</p>}
    <ListTable list="customer" label={t("Customers")} base={base} params={params} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", sort: "number", cell: (row) => row.id }}
      name={{ label: t("Customer"), sort: "name", cell: (row) => <><Link href={`${base}/${row.id}`}>{row.name}</Link>{row.kind && <> <span className={`pill kind-${row.kind}`}>{t(customerKinds[row.kind])}</span></>}
        <span className="row-links no-print"><Link href={`${base}/${row.id}`}>{t("View")}<span className="visually-hidden"> {row.name}</span></Link><Link href={`${base}/${row.id}?tab=contacts`}>{t("Contacts")}<span className="visually-hidden"> {row.name}</span></Link>
          <button type="button" className="danger-text" onClick={() => setAsking({ what: "delete", rows: [row] })}>{t("Delete")}<span className="visually-hidden"> {row.name}</span></button></span></> }}
      rowClass={(row) => row.active ? undefined : "row-off"} rowTitle={(row) => row.name}
      bulk={(chosen, clear) => <Menu label={t("Change selected")} icon={<ListChecks size={15} aria-hidden="true" />} size="compact" align="start">
        <button type="button" className="menu-item" onClick={() => void apply(chosen, "activate", clear)}>{t("Make active")}</button>
        <button type="button" className="menu-item" onClick={() => void apply(chosen, "deactivate", clear)}>{t("Make inactive")}</button>
        {groups.length > 0 && <button type="button" className="menu-item" onClick={() => setAsking({ what: "groups", rows: chosen, clear })}>{t("Set groups…")}</button>}
        <a className="menu-item" href={`/customer-export?${params}&ids=${chosen.map(({ id }) => id).join(",")}`} download>{t("Export selected (CSV)")}</a>
        <button type="button" className="menu-item danger-text" onClick={() => setAsking({ what: "delete", rows: chosen, clear })}>{t("Delete selected")}</button></Menu>}
      exportHref={`/customer-export?${params}`} search={search} empty={empty} />
    {asking?.what === "delete" && createPortal(<DeletePrompt title={asking.rows.length === 1 ? t("Delete “{title}”?", { title: asking.rows[0].name }) : t("Delete the {count} selected?", { count: asking.rows.length })}
      description={t("The customer and its contacts are gone for good. Customers with projects, documents or other records are kept: make those inactive instead.")}
      action={async (state, data) => { const result = await deleteCustomers(asking.rows.map(({ id }) => id), state, data); if (result.saved) asking.clear?.(); return result; }} onClose={() => setAsking(null)} />, document.body)}
    {asking?.what === "groups" && createPortal(<GroupsPrompt count={asking.rows.length} groups={groups} onClose={() => setAsking(null)}
      action={async (state, data) => { const result = await changeCustomers(asking.rows.map(({ id }) => id), "groups", state, data); if (result.saved) asking.clear?.(); return result; }} />, document.body)}
  </>;
}

/** The number, to call, and WhatsApp beside it. */
export function PhoneLinks({ phone }: { phone?: string | null }) {
  const t = useT();
  const whatsapp = whatsappHref(phone);
  if (!phone) return dash;
  return <span className="phone-links"><a className="nowrap" href={`tel:${phone.replace(/[^+\d]/g, "")}`}>{phone}</a>{whatsapp && <a className="no-print muted" href={whatsapp} target="_blank" rel="noopener noreferrer">{t("WhatsApp")}<span className="visually-hidden"> {phone} {t("(opens in a new tab)")}</span></a>}</span>;
}

function GroupsPrompt({ count, groups, action, onClose }: { count: number; groups: Group[]; action: (state: CustomerActionState, data: FormData) => Promise<CustomerActionState>; onClose: () => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [state, submit, pending] = useActionState(action, {});
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  useEffect(() => { if (state.saved) dialog.current?.close(); }, [state.saved]);
  return <dialog ref={dialog} className="send-dialog panel" aria-labelledby={title} onClose={onClose} onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <h2 id={title}>{count === 1 ? t("Set the groups of 1 customer") : t("Set the groups of {count} customers", { count })}</h2>
    <form action={submit} className="form-stack">
      <fieldset className="staff-picker"><legend>{t("Groups")}</legend><div className="staff-options">{groups.map((group) => <label key={group.id} className="staff-option"><input type="checkbox" name="group_ids" value={group.id} /> {group.name}</label>)}</div></fieldset>
      <p className="field-hint">{t("These replace the groups they are in now. Tick nothing to take them out of every group.")}</p>
      {state.message && !state.saved && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="button" disabled={pending} onClick={() => dialog.current?.close()}>{t("Cancel")}</Button><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save")}</Button></div>
    </form>
  </dialog>;
}
