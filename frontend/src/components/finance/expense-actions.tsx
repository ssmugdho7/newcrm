"use client";

import Link from "@/platform/link";
import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { ArrowRightLeft, Pencil } from "lucide-react";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { Menu } from "@/components/menu";
import { Button, buttonClass } from "@/components/ui";
import { deleteExpense, invoiceExpense } from "@/lib/expense-actions";
import type { Expense } from "@/lib/finance";

/** The buttons beside the title, as on the legacy page: edit, charge the customer, copy, print and delete. */
export function ExpenseActions({ expense, editable }: { expense: Expense; editable: boolean }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<string>();
  const [busy, start] = useTransition();
  const billable = editable && expense.billable && !expense.invoice && expense.customer;
  return <div className="contract-actions no-print">
    {editable && <Link className={buttonClass()} href={`/admin/expenses/${expense.id}/edit`}><Pencil size={16} aria-hidden="true" />{t("Edit")}</Link>}
    {billable && <Button type="button" variant="primary" disabled={busy} onClick={() => start(async () => setMessage((await invoiceExpense(expense.id)).message))}><ArrowRightLeft size={16} aria-hidden="true" />{busy ? t("Working…") : t("Convert to invoice")}</Button>}
    <Menu label={t("More")}>
      {editable && <Link className="menu-item" href={`/admin/expenses/new?copy=${expense.id}`}>{t("Copy this expense")}</Link>}
      <button type="button" className="menu-item" onClick={() => window.setTimeout(() => window.print(), 50)}>{t("Print or save as PDF")}</button>
      {editable && <button type="button" className="menu-item danger-text" onClick={() => setAsking(true)}>{t("Delete")}</button>}
    </Menu>
    {message && <p className="notice error" role="alert">{t(message)}</p>}
    {asking && createPortal(<DeletePrompt title={t("Delete this expense?")} description={t("It moves to Trash and drops out of reports. An administrator can restore it.")} action={deleteExpense.bind(null, expense.id)} onClose={() => setAsking(false)} />, document.body)}
  </div>;
}
