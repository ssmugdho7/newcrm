"use client";

import Link from "@/platform/link";
import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Ellipsis } from "lucide-react";
import { ContactDeletePrompt } from "./contacts-table";
import { Menu } from "@/components/menu";
import { useT } from "@/components/i18n-provider";
import { sendPasswordLink, visitPortal, type CustomerActionState } from "@/lib/customer-actions";

type Props = { customer: number; contact: { id: number; name: string; email: string | null; portal_enabled: boolean }; /** The account is on. */ open: boolean; admin: boolean };

/** What can be done for one contact: change them, email a password link, see the portal as they do, delete. */
export function ContactButtons({ customer, contact, open, admin }: Props) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<CustomerActionState>({});
  const [busy, start] = useTransition();
  const portal = contact.portal_enabled && open;
  const run = (action: typeof sendPasswordLink) => start(async () => setState(await action(customer, contact.id) ?? {}));
  return <>
    <Menu label="" name={t("More for {name}", { name: contact.name })} icon={<Ellipsis size={16} aria-hidden="true" />} size="compact" disabled={busy}>
      <Link className="menu-item" href={`/admin/customers/${customer}/contacts/${contact.id}`}>{t("Edit")}</Link>
      {contact.email && portal && <button type="button" className="menu-item" onClick={() => run(sendPasswordLink)}>{t("Email a password link")}</button>}
      {admin && portal && <button type="button" className="menu-item" onClick={() => run(visitPortal)}>{t("See the portal as this contact")}</button>}
      <button type="button" className="menu-item danger-text" onClick={() => setAsking(true)}>{t("Delete")}</button>
    </Menu>
    {state.message && <small className={state.saved ? "muted" : "field-error"} role="status">{t(state.message)}</small>}
    {asking && createPortal(<ContactDeletePrompt customer={customer} contact={contact} onClose={() => setAsking(false)} />, document.body)}
  </>;
}
