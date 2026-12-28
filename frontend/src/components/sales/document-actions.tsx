"use client";

import Link from "@/platform/link";
import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "@/platform/router";
import { ArrowRightLeft, Banknote, BellRing, Copy, ExternalLink, FileText, Mail, MoreHorizontal, Pencil, Send } from "lucide-react";
import { DeletePrompt } from "@/components/delete-dialog";
import { Menu } from "@/components/menu";
import { SendDialog } from "@/components/send-dialog";
import { Button, buttonClass } from "@/components/ui";
import { salesLabels, type SalesContact, type SalesDocument } from "@/lib/sales";
import { clearEstimateSignature, convertEstimate, copySalesDocument, deleteSalesDocument, markEstimate, moveSalesDocument, pauseReminders, sendSalesDocument, stopRecurring, type SalesState } from "@/lib/sales-actions";
import { useT } from "@/components/i18n-provider";

type Props = { document: SalesDocument; contacts: SalesContact[]; editable: boolean; admin: boolean; canMakeProject: boolean; /** Save and send opens the email window straight away. */ startSending?: boolean };

/** The buttons beside the title, as on the legacy page: edit, view, PDF, send, the next step, and everything else under More. */
export function DocumentActions({ document: record, contacts, editable, admin, canMakeProject, startSending = false }: Props) {
  const t = useT();
  const router = useRouter();
  const { id, kind, status, revision, answer } = record;
  const estimate = kind === "estimate", invoice = kind === "invoice", draft = status === "draft", sent = status === "published";
  const converted = Boolean(record.converted_invoice);
  const [ask, setAsk] = useState<"delete" | "clear" | "void" | "send" | "overdue" | null>(startSending && editable && status !== "void" ? "send" : null);
  const [state, setState] = useState<SalesState>({});
  const [busy, start] = useTransition();
  const pdf = `/document-pdf/staff/${id}`, link = record.public_path;
  const signed = Boolean(record.signed?.signature);
  const changeable = editable && status !== "void" && answer !== "accepted" && !(sent && converted);
  const run = (action: () => Promise<SalesState>) => start(async () => { const result = await action(); setState(result); if (result.saved) router.refresh(); });
  const copy = () => start(async () => { const result = await copySalesDocument(id); if (result.id) router.push(`/admin/sales/${result.id}/edit`); else setState(result); });
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(`${window.location.origin}${link}`); setState({ saved: true, message: "Link copied." }); }
    catch { window.prompt(t("Copy this link"), `${window.location.origin}${link}`); }
  };
  const close = () => { setAsk(null); if (startSending) window.history.replaceState(null, "", window.location.pathname); };
  const item = (label: string, action: () => void, danger = false) => <button type="button" className={danger ? "menu-item danger-text" : "menu-item"} disabled={busy} onClick={action}>{t(label)}</button>;
  const label = t(salesLabels[kind]).toLowerCase();
  return <div className="contract-actions no-print">
    {changeable && <Link className={buttonClass()} href={`/admin/sales/${id}/edit`}><Pencil size={16} aria-hidden="true" />{t("Edit")}</Link>}
    {link && <a className={buttonClass()} href={link} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />{t("View as customer")}<span className="visually-hidden"> {t("(opens the page customers see without signing in)")}</span></a>}
    <Menu label="PDF" icon={<FileText size={16} aria-hidden="true" />}>
      <a className="menu-item" href={`${pdf}?view=1`}>{t("View PDF")}</a>
      <a className="menu-item" href={`${pdf}?view=1`} target="_blank" rel="noopener noreferrer">{t("View PDF in a new tab")}</a>
      <a className="menu-item" href={pdf} download>{t("Download PDF")}</a>
      <button type="button" className="menu-item" onClick={() => window.setTimeout(() => window.print(), 50)}>{t("Print")}</button>
    </Menu>
    {editable && status !== "void" && <Button type="button" variant={draft ? "primary" : "secondary"} onClick={() => setAsk("send")}>{draft ? <Send size={16} aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}{t("Send to email")}</Button>}
    {editable && invoice && record.payment_status === "overdue" && <Button type="button" onClick={() => setAsk("overdue")}><BellRing size={16} aria-hidden="true" />{t("Send overdue notice")}</Button>}
    {editable && invoice && sent && record.balance_cents > 0 && <a className={buttonClass({ variant: "primary" })} href={`/admin/sales/${id}?pay=1#payments`}><Banknote size={16} aria-hidden="true" />{t("Payment")}</a>}
    {editable && estimate && sent && !converted && answer !== "declined" && <Button type="button" variant="primary" disabled={busy} onClick={() => start(async () => setState(await convertEstimate(id)))}><ArrowRightLeft size={16} aria-hidden="true" />{t("Convert to invoice")}</Button>}
    {(editable || link) && <Menu label={t("More")} icon={<MoreHorizontal size={16} aria-hidden="true" />}>
      {link && <button type="button" className="menu-item" onClick={copyLink}>{t("Copy link")}</button>}
      {editable && <>
        <button type="button" className="menu-item" disabled={busy} onClick={copy}><Copy size={15} aria-hidden="true" />{t("Copy this {kind}", { kind: label })}</button>
        <Link className="menu-item" href={`/admin/sales/new?kind=${kind}${record.customer ? `&customer=${record.customer.id}` : ""}`}>{t("New {kind} for this customer", { kind: label })}</Link>
        {kind !== "credit_note" && (record.project ? <Link className="menu-item" href={`/admin/projects/${record.project.id}`}>{t("View project")}</Link>
          : canMakeProject && record.customer && <Link className="menu-item" href={`/admin/projects/new?document=${id}`}>{t("Convert to project")}</Link>)}
        <hr />
        {draft && item("Mark as sent", () => run(() => moveSalesDocument(id, revision, "publish")))}
        {estimate && sent && !signed && <>
          {answer !== "accepted" && item("Mark as accepted", () => run(() => markEstimate(id, revision, "accepted")))}
          {answer !== "declined" && !converted && item("Mark as declined", () => run(() => markEstimate(id, revision, "declined")))}
          {answer && !converted && item("Take the answer back", () => run(() => markEstimate(id, revision, null)))}</>}
        {admin && signed && !converted && item("Clear signature", () => setAsk("clear"), true)}
        {invoice && sent && record.balance_cents > 0 && item(record.reminders_paused ? "Send overdue reminders again" : "Pause overdue reminders", () => run(() => pauseReminders(id, !record.reminders_paused)))}
        {record.recurrence && sent && item("Stop repeating", () => start(async () => setState(await stopRecurring(id, revision))))}
        {sent && record.paid_cents === 0 && item("Withdraw it (void)", () => setAsk("void"), true)}
        {draft && item("Delete draft", () => setAsk("delete"), true)}
      </>}
    </Menu>}
    {state.message && <p role={state.saved ? "status" : "alert"} className={state.saved ? "field-hint" : "field-error"}>{t(state.message)}</p>}
    {ask === "delete" && createPortal(<DeletePrompt title={t("Delete this draft?")} description={t("The draft moves to Trash. You can restore it from the admin workspace.")} action={deleteSalesDocument.bind(null, { id, revision, kind })} onClose={close} />, document.body)}
    {ask === "void" && createPortal(<DeletePrompt submitLabel={t("Void it")} title={t("Void this {kind}?", { kind: label })} description={t("It stays on record as void and can't be edited or paid any more. This can't be undone.")}
      action={async () => { const result = await moveSalesDocument(id, revision, "void"); if (result.saved) router.refresh(); return result; }} onClose={close} />, document.body)}
    {ask === "clear" && createPortal(<DeletePrompt submitLabel={t("Clear signature")} title={t("Clear the signature?")} description={t("The estimate can be changed and answered again. The history keeps who signed, when and from which address.")} action={clearEstimateSignature.bind(null, id, revision)} onClose={close} />, document.body)}
    {(ask === "send" || ask === "overdue") && createPortal(<SendDialog title={ask === "overdue" ? t("Send overdue notice") : t("Send {kind} to email", { kind: label })} customer={record.customer?.id} contacts={contacts}
      messageHint={t("It goes above the link to the document.")} hint={draft ? t("Sending it makes it final: the customer sees it on their link and in the portal. You can still correct it afterwards.") : undefined}
      action={sendSalesDocument.bind(null, id, revision, ask === "overdue" ? "overdue" : draft ? "draft" : "sent")} onClose={close} onSent={(message) => { setState({ saved: true, message }); router.refresh(); }} />, document.body)}
  </div>;
}
