"use client";

import { useActionState, useState } from "react";
import { Copy, FilePlus2, FileSignature, Send, UserPlus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button } from "@/components/ui";
import { commentOnSolarProposal, deleteSolarAnalysis, makeSolarContract, makeSolarLead, makeSolarProposal, sendSolarProposal, type SolarState } from "@/lib/solar-actions";
import { proposalStatus, type SolarProposal } from "@/lib/solar";

const stamp = (value: string | null) => value ? new Date(value).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "";

function Message({ state }: { state: SolarState }) {
  if (!state.message) return null;
  return <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{state.message}</p>;
}

/** Make a lead from the analysis, or start a proposal. */
export function SolarStep({ id, step }: { id: number; step: "lead" | "proposal" }) {
  const [state, action, pending] = useActionState<SolarState, FormData>(async () => step === "lead" ? makeSolarLead(id) : makeSolarProposal(id), {});
  return <form action={action} className="inline-form">
    <Button variant={step === "proposal" ? "primary" : "secondary"} disabled={pending}>
      {step === "lead" ? <UserPlus size={16} aria-hidden="true" /> : <FilePlus2 size={16} aria-hidden="true" />}
      {step === "lead" ? (pending ? "Making the lead…" : "Make a lead") : (pending ? "Preparing…" : "Prepare a proposal")}
    </Button>
    <Message state={state} />
  </form>;
}

export function SolarContractForm({ id, templates }: { id: number; templates: { id: number; name: string }[] }) {
  const [state, action, pending] = useActionState<SolarState, FormData>(makeSolarContract.bind(null, id), {});
  return <form action={action} className="form-stack">
    <label className="field">Contract template<select name="template_id" defaultValue="" required aria-invalid={Boolean(state.fields?.template_id)}>
      <option value="" disabled>Choose a template</option>
      {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
    </select></label>
    <Message state={state} />
    <div className="form-actions"><Button disabled={pending || !templates.length}><FileSignature size={16} aria-hidden="true" />{pending ? "Making the contract…" : "Make a contract"}</Button></div>
  </form>;
}

function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="copy-link">
    <label className="field">Customer link<input readOnly value={url} onFocus={(event) => event.currentTarget.select()} /></label>
    <Button type="button" size="compact" onClick={() => { void navigator.clipboard?.writeText(url).then(() => setCopied(true)); }}><Copy size={15} aria-hidden="true" />{copied ? "Copied" : "Copy link"}</Button>
  </div>;
}

/** One proposal: its state, its link, sending it by email and the comments with the customer. */
export function SolarProposalCard({ proposal, analysisId, email }: { proposal: SolarProposal; analysisId: number; email: string | null }) {
  const [sendState, send, sending] = useActionState<SolarState, FormData>(sendSolarProposal.bind(null, proposal.id, analysisId), {});
  const [commentState, comment, commenting] = useActionState<SolarState, FormData>(commentOnSolarProposal.bind(null, proposal.id, analysisId), {});
  const tone = { draft: "pill-draft", sent: "pill-open", accepted: "pill-won", declined: "pill-lost" }[proposal.status];
  return <article className="solar-proposal">
    <header><h3>{proposal.title}</h3><span className={`pill ${tone}`}>{proposalStatus[proposal.status]}</span></header>
    <p className="muted">
      {proposal.status === "accepted" && `Accepted by ${proposal.accepted_name ?? "the customer"} on ${stamp(proposal.accepted_at)}. `}
      {proposal.status === "declined" && `Declined on ${stamp(proposal.declined_at)}. `}
      {proposal.sent_at && `Sent to ${proposal.sent_to} on ${stamp(proposal.sent_at)}. `}
      {proposal.open && proposal.expires_on && `Open until ${new Date(`${proposal.expires_on}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })}.`}
      {!proposal.open && proposal.status !== "accepted" && proposal.status !== "declined" && "This proposal has expired. Prepare a new one."}
    </p>
    <CopyLink url={proposal.url} />
    {proposal.open && <details className="solar-send">
      <summary>Send by email</summary>
      <form action={send} key={sendState.stamp} className="form-stack">
        <label className="field">Email<input name="email" type="email" required maxLength={191} defaultValue={email ?? ""} aria-invalid={Boolean(sendState.fields?.email)} />
          {sendState.fields?.email && <small className="field-error">{sendState.fields.email[0]}</small>}</label>
        <label className="field">Message (optional)<textarea name="message" rows={3} maxLength={2000} /></label>
        <Message state={sendState} />
        <div className="form-actions"><Button variant="primary" disabled={sending}><Send size={16} aria-hidden="true" />{sending ? "Sending…" : "Send proposal"}</Button></div>
      </form>
    </details>}
    <section aria-label={`Comments on ${proposal.title}`} className="solar-comments">
      <h4>Comments</h4>
      {proposal.comments.length ? <ol>{proposal.comments.map((item) => <li key={item.id} className={item.staff ? "staff" : "customer"}>
        <p><strong>{item.author}</strong> <small className="muted">{item.staff ? "Team" : "Customer"} · {stamp(item.created_at)}</small></p><p>{item.body}</p>
      </li>)}</ol> : <p className="muted">No comments yet. The customer can write here from the proposal link.</p>}
      <form action={comment} key={commentState.stamp} className="form-stack">
        <label className="field">Reply<textarea name="body" rows={2} maxLength={2000} required aria-invalid={Boolean(commentState.fields?.body)} /></label>
        {!commentState.saved && <Message state={commentState} />}
        <div className="form-actions"><Button disabled={commenting}>{commenting ? "Saving…" : "Add comment"}</Button></div>
      </form>
    </section>
  </article>;
}

export function DeleteSolarAnalysis({ id, name }: { id: number; name: string }) {
  return <DeleteDialog label="Delete analysis" title={`Delete the analysis for ${name}?`}
    description="It is removed for good with its proposals, and customer links stop working. Leads and contracts made from it stay." action={deleteSolarAnalysis.bind(null, id)} />;
}
