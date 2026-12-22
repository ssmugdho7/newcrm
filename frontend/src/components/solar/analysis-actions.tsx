"use client";

import { useActionState, useState } from "react";
import { Copy, FilePlus2, FileSignature, Send, UserPlus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button } from "@/components/ui";
import { commentOnSolarProposal, deleteSolarAnalysis, makeSolarContract, makeSolarLead, makeSolarProposal, sendSolarProposal, type SolarState } from "@/lib/solar-actions";
import { proposalStatus, type SolarProposal } from "@/lib/solar";
import { useT } from "@/components/i18n-provider";
import { intlLocale, type T } from "@/lib/i18n";

const stamp = (value: string | null, t: T) => value ? new Date(value).toLocaleString(intlLocale(t.locale), { dateStyle: "medium", timeStyle: "short" }) : "";

function Message({ state }: { state: SolarState }) {
  const t = useT();
  if (!state.message) return null;
  return <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>;
}

/** Make a lead from the analysis, or start a proposal. */
export function SolarStep({ id, step }: { id: number; step: "lead" | "proposal" }) {
  const t = useT();
  const [state, action, pending] = useActionState<SolarState, FormData>(async () => step === "lead" ? makeSolarLead(id) : makeSolarProposal(id), {});
  return <form action={action} className="inline-form">
    <Button variant={step === "proposal" ? "primary" : "secondary"} disabled={pending}>
      {step === "lead" ? <UserPlus size={16} aria-hidden="true" /> : <FilePlus2 size={16} aria-hidden="true" />}
      {step === "lead" ? pending ? t("Making the lead…") : t("Make a lead") : pending ? t("Preparing…") : t("Prepare a proposal")}
    </Button>
    <Message state={state} />
  </form>;
}

export function SolarContractForm({ id, templates }: { id: number; templates: { id: number; name: string }[] }) {
  const t = useT();
  const [state, action, pending] = useActionState<SolarState, FormData>(makeSolarContract.bind(null, id), {});
  return <form action={action} className="form-stack">
    <label className="field">{t("Contract template")}<select name="template_id" defaultValue="" required aria-invalid={Boolean(state.fields?.template_id)}>
      <option value="" disabled>{t("Choose a template")}</option>
      {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
    </select></label>
    <Message state={state} />
    <div className="form-actions"><Button disabled={pending || !templates.length}><FileSignature size={16} aria-hidden="true" />{pending ? t("Making the contract…") : t("Make a contract")}</Button></div>
  </form>;
}

function CopyLink({ url }: { url: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return <div className="copy-link">
    <label className="field">{t("Customer link")}<input readOnly value={url} onFocus={(event) => event.currentTarget.select()} /></label>
    <Button type="button" size="compact" onClick={() => { void navigator.clipboard?.writeText(url).then(() => setCopied(true)); }}><Copy size={15} aria-hidden="true" />{copied ? t("Copied") : t("Copy link")}</Button>
  </div>;
}

/** One proposal: its state, its link, sending it by email and the comments with the customer. */
export function SolarProposalCard({ proposal, analysisId, email }: { proposal: SolarProposal; analysisId: number; email: string | null }) {
  const t = useT();
  const [sendState, send, sending] = useActionState<SolarState, FormData>(sendSolarProposal.bind(null, proposal.id, analysisId), {});
  const [commentState, comment, commenting] = useActionState<SolarState, FormData>(commentOnSolarProposal.bind(null, proposal.id, analysisId), {});
  const tone = { draft: "pill-draft", sent: "pill-open", accepted: "pill-won", declined: "pill-lost" }[proposal.status];
  return <article className="solar-proposal">
    <header><h3>{proposal.title}</h3><span className={`pill ${tone}`}>{t(proposalStatus[proposal.status])}</span></header>
    <p className="muted">
      {proposal.status === "accepted" && `${t("Accepted by {accepted_name} on {date}.", { accepted_name: t(proposal.accepted_name ?? "the customer"), date: stamp(proposal.accepted_at, t) })} `}
      {proposal.status === "declined" && `${t("Declined on {date}.", { date: stamp(proposal.declined_at, t) })} `}
      {proposal.sent_at && `${t("Sent to {sent_to} on {date}.", { sent_to: proposal.sent_to ?? "", date: stamp(proposal.sent_at, t) })} `}
      {proposal.open && proposal.expires_on && t("Open until {date}.", { date: new Date(`${proposal.expires_on}T12:00:00`).toLocaleDateString(intlLocale(t.locale), { dateStyle: "medium" }) })}
      {!proposal.open && proposal.status !== "accepted" && proposal.status !== "declined" && t("This proposal has expired. Prepare a new one.")}
    </p>
    <CopyLink url={proposal.url} />
    {proposal.open && <details className="solar-send">
      <summary>{t("Send by email")}</summary>
      <form action={send} key={sendState.stamp} className="form-stack">
        <label className="field">{t("Email")}<input name="email" type="email" required maxLength={191} defaultValue={email ?? ""} aria-invalid={Boolean(sendState.fields?.email)} />
          {sendState.fields?.email && <small className="field-error">{t(sendState.fields.email[0])}</small>}</label>
        <label className="field">{t("Message (optional)")}<textarea name="message" rows={3} maxLength={2000} /></label>
        <Message state={sendState} />
        <div className="form-actions"><Button variant="primary" disabled={sending}><Send size={16} aria-hidden="true" />{sending ? t("Sending…") : t("Send proposal")}</Button></div>
      </form>
    </details>}
    <section aria-label={t("Comments on {title}", { title: proposal.title })} className="solar-comments">
      <h4>{t("Comments")}</h4>
      {proposal.comments.length ? <ol>{proposal.comments.map((item) => <li key={item.id} className={item.staff ? "staff" : "customer"}>
        <p><strong>{item.author}</strong> <small className="muted">{item.staff ? t("Team") : t("Customer")} · {stamp(item.created_at, t)}</small></p><p>{item.body}</p>
      </li>)}</ol> : <p className="muted">{t("No comments yet. The customer can write here from the proposal link.")}</p>}
      <form action={comment} key={commentState.stamp} className="form-stack">
        <label className="field">{t("Reply")}<textarea name="body" rows={2} maxLength={2000} required aria-invalid={Boolean(commentState.fields?.body)} /></label>
        {!commentState.saved && <Message state={commentState} />}
        <div className="form-actions"><Button disabled={commenting}>{commenting ? t("Saving…") : t("Add comment")}</Button></div>
      </form>
    </section>
  </article>;
}

export function DeleteSolarAnalysis({ id, name }: { id: number; name: string }) {
  const t = useT();
  return <DeleteDialog label={t("Delete analysis")} title={t("Delete the analysis for {name}?", { name })}
    description={t("It is removed for good with its proposals, and customer links stop working. Leads and contracts made from it stay.")} action={deleteSolarAnalysis.bind(null, id)} />;
}
