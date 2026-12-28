"use client";

import Link from "@/platform/link";
import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { Menu } from "@/components/menu";
import { deleteLead, markLead } from "@/lib/lead-actions";

type Props = { lead: { id: number; name: string; lost: boolean; junk: boolean }; editable: boolean; canDelete: boolean; solar: boolean };

/** What the legacy "More" button did: lost, junk, print and delete, plus an appointment or a solar analysis. */
export function LeadMenu({ lead, editable, canDelete, solar }: Props) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<string>();
  const [busy, start] = useTransition();
  const mark = (change: Parameters<typeof markLead>[1]) => start(async () => setMessage((await markLead(lead.id, change)).message));
  return <>
    <Menu label={t("More")} disabled={busy}>
      <Link className="menu-item" href={`/admin/calendar/new?lead=${lead.id}`}>{t("Book appointment")}</Link>
      {solar && <Link className="menu-item" href={`/admin/solar?lead=${lead.id}`}>{t("Solar analysis")}</Link>}
      {editable && !lead.lost && <button type="button" className="menu-item" onClick={() => mark({ status: "lost" })}>{t("Mark as lost")}</button>}
      {editable && <button type="button" className="menu-item" onClick={() => mark({ junk: !lead.junk })}>{lead.junk ? t("Not junk") : t("Mark as junk")}</button>}
      <button type="button" className="menu-item" onClick={() => window.setTimeout(() => window.print(), 50)}>{t("Print or save as PDF")}</button>
      {canDelete && <button type="button" className="menu-item danger-text" onClick={() => setAsking(true)}>{t("Delete")}</button>}
    </Menu>
    {message && <p className="notice error" role="alert">{t(message)}</p>}
    {asking && createPortal(<DeletePrompt title={t("Delete {name}?", { name: lead.name })} description={t("This lead will move to Trash. An administrator can restore it with its assignments and status.")}
      action={deleteLead.bind(null, lead.id)} onClose={() => setAsking(false)} />, document.body)}
  </>;
}
