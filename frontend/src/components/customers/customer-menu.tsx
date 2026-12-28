"use client";

import Link from "@/platform/link";
import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { Menu } from "@/components/menu";
import { deleteCustomer, setCustomerActive, visitPortal, type CustomerActionState } from "@/lib/customer-actions";

type Props = { customer: { id: number; name: string; active: boolean }; /** The contact whose portal an administrator can look at. */ visit: number | null };

/** The rest of what can be done with a customer: look at their portal, turn the account off, delete it. */
export function CustomerMenu({ customer, visit }: Props) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<CustomerActionState>({});
  const [busy, start] = useTransition();
  return <>
    <Menu label={t("More")} disabled={busy}>
      <Link className="menu-item" href={`/admin/calendar/new?customer=${customer.id}`}>{t("Book appointment")}</Link>
      {visit !== null && <button type="button" className="menu-item" onClick={() => start(async () => setState(await visitPortal(customer.id, visit) ?? {}))}>{t("See the portal as this customer")}</button>}
      <button type="button" className="menu-item" onClick={() => start(async () => setState(await setCustomerActive(customer.id, !customer.active)))}>{customer.active ? t("Make inactive") : t("Make active")}</button>
      <button type="button" className="menu-item danger-text" onClick={() => setAsking(true)}>{t("Delete")}</button>
    </Menu>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {asking && createPortal(<DeletePrompt title={t("Delete “{title}”?", { title: customer.name })} description={t("The customer and its contacts are gone for good. Customers with projects, documents or other records are kept: make those inactive instead.")}
      action={deleteCustomer.bind(null, customer.id)} onClose={() => setAsking(false)} />, document.body)}
  </>;
}
