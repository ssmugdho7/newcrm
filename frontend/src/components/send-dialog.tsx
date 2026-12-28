"use client";

import Link from "@/platform/link";
import { useActionState, useEffect, useId, useRef } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/components/i18n-provider";

export type SendState = { message?: string; saved?: boolean };
type Contact = { id: number; name: string; email: string; usual: boolean };
type Props = {
  title: string;
  /** The customer whose contacts can get it, or the one person it goes to. */
  customer?: number; contacts: Contact[]; person?: string;
  /** Something to check before it goes out. */
  warning?: string; hint?: string; messageHint: string;
  /** The PDF is what is being sent, so it isn't a choice. */
  pdfAlways?: boolean;
  action: (state: SendState, data: FormData) => Promise<SendState>; onClose: () => void; onSent: (message?: string) => void;
};

/** Who gets it, a copy for others, a personal message and the PDF. */
export function SendDialog({ title: heading, customer, contacts, person, warning, hint, messageHint, pdfAlways, action: send, onClose, onSent }: Props) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [state, action, pending] = useActionState(async (previous: SendState, data: FormData) => {
    const result = await send(previous, data);
    if (result.saved) { onSent(result.message); dialog.current?.close(); }
    // What was typed stays when something has to be corrected.
    return { ...result, typed: { contacts: data.getAll("contact_ids").map(Number), cc: String(data.get("cc") ?? ""), message: String(data.get("message") ?? ""), pdf: data.get("attach_pdf") === "on" } };
  }, {} as SendState & { typed?: { contacts: number[]; cc: string; message: string; pdf: boolean } });
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const usual = contacts.some((contact) => contact.usual);
  const chosen = (contact: Contact) => state.typed ? state.typed.contacts.includes(contact.id) : usual ? contact.usual : contacts.length === 1;
  return <dialog ref={dialog} className="send-dialog panel" aria-labelledby={title} onClose={onClose} onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <h2 id={title}>{heading}</h2>
    <form action={action} className="form-stack">
      {warning && <p className="notice warning">{warning}</p>}
      {customer ? <fieldset className="staff-picker"><legend>{t("Send to")}</legend>
        <input type="hidden" name="has_contacts" value="1" />
        {contacts.map((contact) => <label key={contact.id} className="staff-option"><input type="checkbox" name="contact_ids" value={contact.id} defaultChecked={chosen(contact)} /> <span>{contact.name} <small className="muted">{contact.email}</small></span></label>)}
        {!contacts.length && <p className="notice warning">{t("This customer has no contact with an email address.")} <Link href={`/admin/customers/${customer}/contacts/new`}>{t("Add contact")}</Link></p>}
      </fieldset> : person && <p>{t("Send to")} <strong>{person}</strong></p>}
      <label className="field">{t("CC (optional)")}<input name="cc" maxLength={500} defaultValue={state.typed?.cc} placeholder={t("name@example.com, other@example.com")} /></label>
      <label className="field">{t("Message (optional)")}<textarea name="message" rows={4} maxLength={5000} defaultValue={state.typed?.message} placeholder={messageHint} /></label>
      {pdfAlways ? <p className="field-hint">{t("The PDF goes with the email.")}</p> : <label className="checkbox-row"><input type="checkbox" name="attach_pdf" defaultChecked={state.typed?.pdf ?? true} /> {t("Attach the PDF")}</label>}
      {hint && <p className="field-hint">{hint}</p>}
      {state.message && !state.saved && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="button" disabled={pending} onClick={() => dialog.current?.close()}>{t("Cancel")}</Button>
        <Button variant="primary" disabled={pending || (Boolean(customer) && !contacts.length)}><Send size={16} aria-hidden="true" />{pending ? t("Sending…") : t("Send")}</Button></div>
    </form>
  </dialog>;
}
