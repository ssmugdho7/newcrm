"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ListTable, type ListColumn } from "@/components/list-table";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { formatDay, paymentMethodLabels, usd } from "@/lib/sales";
import { paymentParams, type PaymentFilters, type PaymentRow } from "@/lib/sales-list";
import { useT } from "@/components/i18n-provider";

const dash = <span className="muted">—</span>;

export function PaymentsTable({ rows, meta, per, filters, prefs, search, empty }: { rows: PaymentRow[]; meta: ListMeta; per: number; filters: PaymentFilters; prefs: ListPrefs; search: ReactNode; empty: ReactNode }) {
  const t = useT();
  const columns: ListColumn<PaymentRow>[] = [
    { id: "method", label: t("Method"), cell: (row) => t(paymentMethodLabels[row.method] ?? row.method) },
    { id: "reference", label: t("Reference"), cell: (row) => row.reference ?? dash },
    { id: "customer", label: t("Customer"), cell: (row) => row.customer ? <Link href={`/admin/customers/${row.customer.id}`}>{row.customer.name}</Link> : dash },
    { id: "amount", label: t("Amount"), numeric: true, cell: (row) => <strong>{usd(row.amount_cents)}</strong> },
    { id: "paid_on", label: t("Date"), cell: (row) => <span className="nowrap">{formatDay(row.paid_on, undefined, t.locale)}</span> },
    { id: "recorded_by", label: t("Recorded by"), extra: true, cell: (row) => row.recorded_by ?? (row.method === "square" ? t("Paid online by the customer") : dash) },
    { id: "note", label: t("Internal note"), extra: true, cell: (row) => row.note ?? dash },
  ];
  const params = paymentParams(filters).toString();
  return <ListTable list="payment" label={t("Payments")} base="/admin/payments" params={params} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
    lead={{ label: "#", cell: (row) => row.id }}
    name={{ label: t("Invoice"), cell: (row) => <>{row.invoice ? <Link href={`/admin/sales/${row.invoice.id}#payments`}>{row.invoice.number}</Link> : dash}{row.invoice && <small className="muted payment-title">{row.invoice.title}</small>}
      <span className="row-links no-print"><a href={`/document-pdf/receipt/${row.id}?view=1`} target="_blank" rel="noopener noreferrer">{t("Receipt")}<span className="visually-hidden"> {t("for payment {id}", { id: row.id })}</span></a></span></> }}
    exportHref={`/sales-export/payments?${params}`} search={search} empty={empty} />;
}
