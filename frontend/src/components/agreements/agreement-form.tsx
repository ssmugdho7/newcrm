"use client";
import { useActionState, useRef, useState, useTransition } from "react";
import { AgreementEditorTools } from "./agreement-editor-tools";
import { ContractTextEditor, type ContractEditorApi } from "./contract-text-editor";
import { Mail, Send } from "lucide-react";
import { Button, Panel } from "../ui";
import { DeleteDialog } from "../delete-dialog";
import { changeAgreement, clearAgreementSignature, emailAgreement, saveAgreement, type AgreementState } from "@/lib/agreement-actions";
import type { Agreement, AgreementKind } from "@/lib/agreements";
import { useT } from "@/components/i18n-provider";

type Party = { id: number; name: string };

export function AgreementForm({ kind, agreement, customer, lead }: { kind: AgreementKind; agreement?: Agreement; customer?: Party | null; lead?: Party | null }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveAgreement.bind(null, agreement?.id ?? null), {});
  const party = customer ?? agreement?.customer ?? null;
  const leadParty = party ? null : lead ?? agreement?.lead ?? null;
  const error = (name: string) => state.fields?.[name]?.[0];
  const terms = useRef<ContractEditorApi>(null);
  const form = useRef<HTMLFormElement>(null);
  return <Panel className="lead-form"><form ref={form} action={action} className="form-stack agreement-form">
    {agreement ? <input type="hidden" name="revision" value={agreement.revision} /> : <input type="hidden" name="kind" value={kind} />}
    {party && <input type="hidden" name="customer" value={party.id} />}
    {leadParty && <input type="hidden" name="lead" value={leadParty.id} />}
    <p className="field-hint">{party ? <>{t("For customer")} <strong>{party.name}</strong></> : leadParty ? <>{t("For lead")} <strong>{leadParty.name}</strong></> : null}</p>
    <label className="field">{t("Title")}<input name="title" required maxLength={180} defaultValue={agreement?.title} placeholder={kind === "contract" ? t("Roof replacement agreement") : t("Kitchen remodel proposal")} aria-invalid={Boolean(error("title")) || undefined} />
      {error("title") && <small className="field-error">{t(error("title"))}</small>}</label>
    <ContractTextEditor id={`terms-${agreement?.id ?? "new"}`} label={kind === "contract" ? t("Terms") : t("Offer")} api={terms}
      defaultValue={agreement?.content ?? ""} defaultFormat={agreement?.content_format ?? "text"}
      tools={<AgreementEditorTools kind={kind} editor={terms} title={() => String(new FormData(form.current ?? undefined).get("title") ?? "")} />}
      placeholder={t("Write it as plain text, or start from a template. Leave a blank line between paragraphs. Fields like {client_company} are filled in when you send it.")}
      invalid={Boolean(error("content"))} describedBy={error("content") ? `terms-error-${agreement?.id ?? "new"}` : undefined} />
    {error("content") && <small id={`terms-error-${agreement?.id ?? "new"}`} className="field-error">{t(error("content"))}</small>}
    <div className="form-grid">
      <label className="field">{kind === "contract" ? t("Contract value (USD)") : t("Total (USD)")}<input name="value" inputMode="decimal" maxLength={16} defaultValue={agreement?.value_cents ? (agreement.value_cents / 100).toFixed(2) : ""} placeholder="12500.00" aria-invalid={Boolean(error("value_cents")) || undefined} />
        {error("value_cents") && <small className="field-error">{t(error("value_cents"))}</small>}</label>
      {kind === "contract" ? <>
        <label className="field">{t("Starts")}<input type="date" name="starts_on" defaultValue={agreement?.starts_on ?? ""} /></label>
        <label className="field">{t("Ends")}<input type="date" name="ends_on" defaultValue={agreement?.ends_on ?? ""} aria-invalid={Boolean(error("ends_on")) || undefined} />
          {error("ends_on") && <small className="field-error">{t(error("ends_on"))}</small>}</label>
      </> : <label className="field">{t("Open until")}<input type="date" name="valid_until" defaultValue={agreement?.valid_until ?? ""} /></label>}
    </div>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save draft")}</Button></div>
  </form></Panel>;
}

export function AgreementControls({ agreement, admin = false }: { agreement: Agreement; admin?: boolean }) {
  const t = useT();
  const revision = agreement.revision ?? 1;
  const operation = agreement.status === "draft" ? "send" : "void";
  const [state, action, pending] = useActionState(changeAgreement.bind(null, agreement.id, revision, operation), {});
  const [mail, setMail] = useState<AgreementState>({});
  const [busy, start] = useTransition();
  const canVoid = agreement.status === "sent" || agreement.status === "accepted";
  return <div className="sales-controls">
    {(agreement.status === "draft" || canVoid) && <form action={action} className="sales-publish">
      {operation === "send" && <label className="checkbox-row"><input type="checkbox" name="notify" defaultChecked /> {t("Email it for signature")}</label>}
      <Button variant={operation === "send" ? "primary" : "secondary"} disabled={pending}>
        {operation === "send" ? <><Send size={16} aria-hidden="true" />{pending ? t("Sending…") : t("Send for signature")}</> : pending ? t("Saving…") : t("Void")}
      </Button>
    </form>}
    {agreement.status === "sent" && <Button disabled={busy} onClick={() => start(async () => setMail(await emailAgreement(agreement.id)))}><Mail size={16} aria-hidden="true" />{busy ? t("Sending…") : t("Email again")}</Button>}
    {admin && agreement.status === "accepted" && <DeleteDialog quiet label={t("Clear signature")} submitLabel={t("Clear signature")} title={t("Clear the signature?")}
      description={t("The {kind} goes back to draft so you can change it and send it for signature again. The signature is removed; a comment keeps who signed, when and from which IP.", { kind: agreement.kind })}
      action={clearAgreementSignature.bind(null, agreement.id, revision)} />}
    {agreement.status !== "accepted" && <DeleteDialog quiet label={agreement.status === "draft" ? t("Delete draft") : t("Delete")} title={t("Delete this {kind}?", { kind: agreement.kind })}
      description={t("It moves to Trash. An administrator can restore it.")} action={changeAgreement.bind(null, agreement.id, revision, "delete")} />}
    {state.message && !state.saved && <p role="alert" className="field-error">{t(state.message)}</p>}
    {mail.message && <p role={mail.saved ? "status" : "alert"} className={mail.saved ? "field-hint" : "field-error"}>{t(mail.message)}</p>}
  </div>;
}
