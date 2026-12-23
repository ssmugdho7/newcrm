"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, FileText, Mail, MoreHorizontal, Send } from "lucide-react";
import { DeletePrompt } from "@/components/delete-dialog";
import { Menu } from "@/components/menu";
import { Button, buttonClass } from "@/components/ui";
import { clearAgreementSignature, copyAgreement, deleteAgreement, markAgreementSigned, moveAgreement, sendAgreement, type AgreementState } from "@/lib/agreement-actions";
import { agreementBase, agreementStatuses, type Agreement, type AgreementContact } from "@/lib/agreements";
import { useT } from "@/components/i18n-provider";

type Props = { agreement: Agreement; contacts: AgreementContact[]; editable: boolean; admin: boolean; canMakeProject: boolean; /** What the saved text still misses. */ gaps: string[] };

/** The buttons beside the title, as on the legacy page: view, PDF, send to email, and everything else under More. */
export function AgreementActions({ agreement, contacts, editable, admin, canMakeProject, gaps }: Props) {
  const t = useT();
  const router = useRouter();
  const [ask, setAsk] = useState<"delete" | "clear" | "send" | null>(null);
  const [state, setState] = useState<AgreementState>({});
  const [busy, start] = useTransition();
  const { id, kind, status, revision = 1 } = agreement;
  const contract = kind === "contract";
  const pdf = `/agreement-pdf/staff/${id}`;
  const link = agreement.public_path;
  const marked = Boolean(agreement.marked_signed_at) && status === "accepted";
  const run = (action: () => Promise<AgreementState>) => start(async () => { const result = await action(); setState(result); if (result.saved) router.refresh(); });
  const copy = () => start(async () => { const result = await copyAgreement(id); if (result.id) router.push(`${agreementBase[kind]}/${result.id}`); else setState(result); });
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(`${window.location.origin}${link}`); setState({ saved: true, message: "Link copied." }); }
    catch { window.prompt(t("Copy this link"), `${window.location.origin}${link}`); }
  };
  const item = (label: string, action: () => void, danger = false) => <button type="button" className={danger ? "menu-item danger-text" : "menu-item"} disabled={busy} onClick={action}>{t(label)}</button>;
  return <div className="contract-actions no-print">
    {link ? <a className={buttonClass()} href={link} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />{contract ? t("View contract") : t("View proposal")}<span className="visually-hidden"> {t("(opens the page the customer sees without signing in)")}</span></a>
      : <a className={buttonClass()} href={`${pdf}?view=1`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />{contract ? t("View contract") : t("View proposal")}</a>}
    <Menu label="PDF" icon={<FileText size={16} aria-hidden="true" />}>
      <a className="menu-item" href={`${pdf}?view=1`}>{t("View PDF")}</a>
      <a className="menu-item" href={`${pdf}?view=1`} target="_blank" rel="noopener noreferrer">{t("View PDF in a new tab")}</a>
      <a className="menu-item" href={pdf} download>{t("Download PDF")}</a>
      <a className="menu-item" href={`${pdf}?view=1`} target="_blank" rel="noopener noreferrer">{t("Print")}</a>
    </Menu>
    {editable && (status === "draft" || status === "sent") && <Button type="button" variant={status === "draft" ? "primary" : "secondary"} onClick={() => setAsk("send")}>{status === "draft" ? <Send size={16} aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}{status === "draft" ? t("Send for signature") : t("Send to email")}</Button>}
    <Menu label={t("More")} icon={<MoreHorizontal size={16} aria-hidden="true" />}>
      {link && <><a className="menu-item" href={link} target="_blank" rel="noopener noreferrer">{t("View as customer")}</a>
        <button type="button" className="menu-item" onClick={copyLink}>{t("Copy link")}</button></>}
      {editable && <>
        {(status === "draft" || status === "sent") && item("Mark as signed", () => run(() => markAgreementSigned(id, revision, true)))}
        {marked && item("Unmark as signed", () => run(() => markAgreementSigned(id, revision, false)))}
        {agreement.project ? <Link className="menu-item" href={`/admin/projects/${agreement.project.id}`}>{t("View project")}</Link>
          : canMakeProject && agreement.customer && <Link className="menu-item" href={`/admin/projects/new?agreement=${id}`}>{t("Convert to project")}</Link>}
        <hr />
        <p className="menu-note"><strong>{t("Status: {status}", { status: agreement.expired ? t("Expired") : t(agreementStatuses[status]) })}</strong><br />{t("These change the status only. Nobody gets an email.")}</p>
        {status === "draft" && item("Mark as sent", () => run(() => moveAgreement(id, revision, "send")))}
        {(status === "sent" || (["declined", "void"].includes(status) && !agreement.signer_name)) && item("Back to draft", () => run(() => moveAgreement(id, revision, "draft")))}
        {status === "sent" && item("Mark as declined", () => run(() => moveAgreement(id, revision, "decline")))}
        {(status === "sent" || status === "accepted") && item("Withdraw it (void)", () => run(() => moveAgreement(id, revision, "void")))}
        <hr />
        <button type="button" className="menu-item" disabled={busy} onClick={copy}><Copy size={15} aria-hidden="true" />{contract ? t("Copy contract") : t("Copy proposal")}</button>
        <Link className="menu-item" href={`${agreementBase[kind]}/new${agreement.customer ? `?customer=${agreement.customer.id}` : ""}`}>{contract ? t("New contract") : t("New proposal")}</Link>
        {admin && status === "accepted" && !marked && item("Clear signature", () => setAsk("clear"), true)}
        {status !== "accepted" && item(contract ? "Delete contract" : "Delete proposal", () => setAsk("delete"), true)}
      </>}
    </Menu>
    {state.message && <p role={state.saved ? "status" : "alert"} className={state.saved ? "field-hint" : "field-error"}>{t(state.message)}</p>}
    {ask === "delete" && createPortal(<DeletePrompt title={t("Delete this {kind}?", { kind: t(kind) })} description={t("It moves to Trash. An administrator can restore it.")} action={deleteAgreement.bind(null, kind, id, revision)} onClose={() => setAsk(null)} />, document.body)}
    {ask === "clear" && createPortal(<DeletePrompt submitLabel={t("Clear signature")} title={t("Clear the signature?")}
      description={t("The {kind} goes back to draft so you can change it and send it for signature again. The signature is removed; a comment keeps who signed, when and from which IP.", { kind: t(kind) })} action={clearAgreementSignature.bind(null, id, revision)} onClose={() => setAsk(null)} />, document.body)}
    {ask === "send" && createPortal(<SendDialog agreement={agreement} contacts={contacts} gaps={gaps} onClose={() => setAsk(null)} onSent={(message) => { setState({ saved: true, message }); router.refresh(); }} />, document.body)}
  </div>;
}

/** Who gets it, a copy for others, a personal message and the PDF. Sending a draft also makes it ready to sign. */
function SendDialog({ agreement, contacts, gaps, onClose, onSent }: { agreement: Agreement; contacts: AgreementContact[]; gaps: string[]; onClose: () => void; onSent: (message?: string) => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const draft = agreement.status === "draft";
  const [state, action, pending] = useActionState(async (previous: AgreementState, data: FormData) => {
    const result = await sendAgreement(agreement.id, agreement.revision ?? 1, draft, previous, data);
    if (result.saved) { onSent(result.message); dialog.current?.close(); }
    // What was typed stays when something has to be corrected.
    return { ...result, typed: { contacts: data.getAll("contact_ids").map(Number), cc: String(data.get("cc") ?? ""), message: String(data.get("message") ?? ""), pdf: data.get("attach_pdf") === "on" } };
  }, {} as AgreementState & { typed?: { contacts: number[]; cc: string; message: string; pdf: boolean } });
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const usual = contacts.some((person) => person.usual);
  const chosen = (person: AgreementContact) => state.typed ? state.typed.contacts.includes(person.id) : usual ? person.usual : contacts.length === 1;
  return <dialog ref={dialog} className="send-dialog panel" aria-labelledby={title} onClose={onClose} onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <h2 id={title}>{agreement.kind === "contract" ? t("Send contract to email") : t("Send proposal to email")}</h2>
    <form action={action} className="form-stack">
      {gaps.length > 0 && <p className="notice warning">{t("Check the text first. These have no value yet: {fields}.", { fields: gaps.join(", ") })}</p>}
      {agreement.customer ? <fieldset className="staff-picker"><legend>{t("Send to")}</legend>
        <input type="hidden" name="has_contacts" value="1" />
        {contacts.map((person) => <label key={person.id} className="staff-option"><input type="checkbox" name="contact_ids" value={person.id} defaultChecked={chosen(person)} /> <span>{person.name} <small className="muted">{person.email}</small></span></label>)}
        {!contacts.length && <p className="notice warning">{t("This customer has no contact with an email address.")} <Link href={`/admin/customers/${agreement.customer.id}/contacts/new`}>{t("Add contact")}</Link></p>}
      </fieldset> : agreement.lead && <p>{t("Send to")} <strong>{agreement.lead.name}</strong></p>}
      <label className="field">{t("CC (optional)")}<input name="cc" maxLength={500} defaultValue={state.typed?.cc} placeholder={t("name@example.com, other@example.com")} /></label>
      <label className="field">{t("Message (optional)")}<textarea name="message" rows={4} maxLength={5000} defaultValue={state.typed?.message} placeholder={t("It goes above the link to read and sign.")} /></label>
      <label className="checkbox-row"><input type="checkbox" name="attach_pdf" defaultChecked={state.typed?.pdf ?? true} /> {t("Attach the PDF")}</label>
      {draft && <p className="field-hint">{t("The fields are filled in and the customer can read and sign it from the link. You can still correct it until it is signed.")}</p>}
      {state.message && !state.saved && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="button" disabled={pending} onClick={() => dialog.current?.close()}>{t("Cancel")}</Button>
        <Button variant="primary" disabled={pending || (Boolean(agreement.customer) && !contacts.length)}><Send size={16} aria-hidden="true" />{pending ? t("Sending…") : t("Send")}</Button></div>
    </form>
  </dialog>;
}
