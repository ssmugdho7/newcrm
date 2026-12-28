"use client";

import Link from "@/platform/link";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PhoneLinks } from "./customers-table";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { ListTable, type ListColumn } from "@/components/list-table";
import { formatDate } from "@/lib/crm";
import { deleteContact } from "@/lib/customer-actions";
import { contactParams, contactQuery, type ContactFilters, type ContactRow } from "@/lib/customer-list";
import type { ListMeta, ListPrefs } from "@/lib/list-view";

const dash = <span className="muted">—</span>;

/** Every contact of every customer, with the legacy columns. */
export function ContactsTable({ rows, meta, per, filters, prefs, search, empty }: { rows: ContactRow[]; meta: ListMeta; per: number; filters: ContactFilters; prefs: ListPrefs; search: ReactNode; empty: ReactNode }) {
  const t = useT();
  const [asking, setAsking] = useState<ContactRow | null>(null);
  const page = (row: ContactRow) => `/admin/customers/${row.customer.id}/contacts/${row.id}`;
  const columns: ListColumn<ContactRow>[] = [
    { id: "email", label: t("Email"), sort: "email", cell: (row) => row.email ? <a href={`mailto:${row.email}`}>{row.email}</a> : dash },
    { id: "customer", label: t("Customer"), sort: "customer", cell: (row) => <><Link href={`/admin/customers/${row.customer.id}`}>{row.customer.name}</Link>{!row.customer.active && <> <span className="pill pill-closed">{t("Inactive")}</span></>}</> },
    { id: "phone", label: t("Phone"), cell: (row) => <PhoneLinks phone={row.phone} /> },
    { id: "title", label: t("Job title"), cell: (row) => row.title ?? dash },
    { id: "last_login_at", label: t("Last sign-in"), sort: "last_login_at", cell: (row) => row.last_login_at ? <span className="nowrap">{formatDate(row.last_login_at, t.locale)}</span> : <span className="muted">{t("Never")}</span> },
    { id: "portal", label: t("Portal access"), cell: (row) => <span className={`pill ${row.portal_enabled && row.customer.active ? "pill-won" : "pill-lost"}`}>{row.portal_enabled && row.customer.active ? t("On") : t("Off")}</span> },
  ];
  return <>
    <ListTable list="contact" label={t("Contacts")} base="/admin/customers/contacts" params={contactParams(filters).toString()} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", cell: (row) => row.id }}
      name={{ label: t("Name"), sort: "name", cell: (row) => <><Link href={page(row)}>{row.name}</Link>{row.primary && <> <span className="pill">{t("Primary")}</span></>}
        <span className="row-links no-print"><Link href={page(row)}>{t("Edit")}<span className="visually-hidden"> {row.name}</span></Link><button type="button" className="danger-text" onClick={() => setAsking(row)}>{t("Delete")}<span className="visually-hidden"> {row.name}</span></button></span></> }}
      rowClass={(row) => row.customer.active ? undefined : "row-off"}
      exportHref={`/contact-export?${contactQuery(filters)}`} search={search} empty={empty} />
    {asking && createPortal(<ContactDeletePrompt customer={asking.customer.id} contact={asking} onClose={() => setAsking(null)} />, document.body)}
  </>;
}

export function ContactDeletePrompt({ customer, contact, onClose }: { customer: number; contact: { id: number; name: string }; onClose: () => void }) {
  const t = useT();
  return <DeletePrompt title={t("Delete “{title}”?", { title: contact.name })} description={t("They can no longer sign in to the portal, and their email address is free to use again. What they signed or wrote stays, with their name.")}
    action={deleteContact.bind(null, customer, contact.id)} onClose={onClose} />;
}
