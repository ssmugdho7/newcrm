"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Copy, PenLine, Send } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { SignaturePad } from "@/components/agreements/sign-form";
import {
  countersignVendorContract, deleteVendorContract, deleteVendorContractTemplate, saveVendorContract, saveVendorContractTemplate,
  transitionVendorContract, type ContractState,
} from "@/lib/vendor-contract-actions";
import type { VendorContract, VendorContractOptions, VendorContractTemplate } from "@/lib/vendor-contracts";

function Notice({ state }: { state: ContractState }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

/** New contract (pick a subcontractor and, optionally, a template) or edit a draft. */
export function VendorContractForm({ contract, options, vendorId }: { contract?: VendorContract; options?: VendorContractOptions; vendorId?: number | null }) {
  const [state, action, pending] = useActionState(saveVendorContract.bind(null, contract?.id ?? null, contract?.revision ?? null), {});
  const projects = options?.projects ?? (contract?.project ? [contract.project] : []);
  return <form action={action} className="form-stack">
    {!contract && options && <div className="form-grid">
      <label className="field">Subcontractor or supplier<select name="vendor_id" required defaultValue={vendorId ?? ""}>
        <option value="" disabled>Choose…</option>{options.vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}
      </select></label>
      <label className="field">Start from a template (optional)<select name="template_id" defaultValue="">
        <option value="">No template</option>{options.templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
      </select></label>
    </div>}
    <label className="field">Title<input name="title" required maxLength={180} defaultValue={contract?.title} placeholder="Roof labor, Harbor project" /></label>
    <div className="form-grid">
      <label className="field">Project (optional)<select name="project_id" defaultValue={contract?.project?.id ?? ""}>
        <option value="">No project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select></label>
      <label className="field">Contract value (USD)<input name="value" inputMode="decimal" maxLength={14} defaultValue={contract ? (contract.value_cents / 100).toFixed(2) : ""} placeholder="0.00" /></label>
      <label className="field">Starts<input name="starts_on" type="date" defaultValue={contract?.starts_on ?? ""} /></label>
      <label className="field">Ends<input name="ends_on" type="date" defaultValue={contract?.ends_on ?? ""} /></label>
    </div>
    <label className="field">Terms<textarea name="body" rows={12} maxLength={60000} defaultValue={contract?.body}
      placeholder={contract ? undefined : "Type the terms, or leave this empty to use the template's wording."} aria-describedby="contract-terms-help" /></label>
    {!contract && options && <p className="muted" id="contract-terms-help">Templates fill in {options.placeholders.join(", ")}.</p>}
    <Notice state={state} />
    <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? "Saving…" : contract ? "Save draft" : "Create draft"}</Button>
      {!contract && <Link className={buttonClass()} href="/admin/vendor-contracts">Cancel</Link>}</div>
  </form>;
}

function Transition({ contract, action, label, variant = "secondary", email = false }: { contract: VendorContract; action: "send" | "withdraw"; label: string; variant?: "primary" | "secondary"; email?: boolean }) {
  const [state, submit, pending] = useActionState(transitionVendorContract.bind(null, contract.id, contract.revision, action), {});
  return <form action={submit} className="form-stack">
    {email && <label className="checkbox-row" htmlFor="contract-email"><input id="contract-email" type="checkbox" name="email" defaultChecked={Boolean(contract.vendor_email)} disabled={!contract.vendor_email} />
      {contract.vendor_email ? `Email the link to ${contract.vendor_email}` : "No email on file for this vendor; share the link yourself"}</label>}
    <Notice state={state} />
    <div><Button variant={variant} disabled={pending}>{action === "send" && <Send size={15} aria-hidden="true" />}{pending ? "Working…" : label}</Button></div>
  </form>;
}

export function CopyLink({ path, label = "Signing link" }: { path: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  return <div className="copy-link">
    <label className="field">{label}<input readOnly value={url} onFocus={(event) => event.currentTarget.select()} /></label>
    <Button type="button" size="compact" onClick={() => { void navigator.clipboard?.writeText(url).then(() => setCopied(true)); }}><Copy size={15} aria-hidden="true" />{copied ? "Copied" : "Copy link"}</Button>
  </div>;
}

/** Send, withdraw, cancel, countersign and delete, depending on where the contract is. */
export function VendorContractActions({ contract }: { contract: VendorContract }) {
  const [signState, sign, signing] = useActionState(countersignVendorContract.bind(null, contract.id, contract.revision), {});
  const [signature, setSignature] = useState("");
  const canCountersign = (contract.status === "sent" || contract.status === "signed") && !contract.company_signed_at;
  return <div className="form-stack">
    {contract.status === "draft" && <Transition contract={contract} action="send" label="Send for signature" variant="primary" email />}
    {contract.public_path && contract.status === "sent" && <CopyLink path={contract.public_path} />}
    {contract.status === "sent" && <Transition contract={contract} action="withdraw" label="Withdraw to edit" />}
    {canCountersign && <Panel className="agreement-sign"><h2><PenLine size={18} aria-hidden="true" /> Countersign for the company</h2>
      <form action={sign} className="form-stack">
        <input type="hidden" name="signature" value={signature} />
        <label className="field">Your full name<input name="name" required maxLength={120} autoComplete="name" /></label>
        <div className="field"><span>Signature</span><SignaturePad onChange={setSignature} /></div>
        <Notice state={signState} />
        <div><Button variant="primary" disabled={signing || !signature}>{signing ? "Signing…" : "Countersign"}</Button></div>
      </form></Panel>}
    {["draft", "sent", "signed"].includes(contract.status) && <DeleteDialog quiet label="Cancel contract" submitLabel="Cancel contract" title={`Cancel ${contract.number}?`}
      description="The signing link stops working and the contract is kept as cancelled." action={transitionVendorContract.bind(null, contract.id, contract.revision, "cancel")} />}
    {["draft", "cancelled", "declined"].includes(contract.status) && !contract.vendor_signed_at && <DeleteDialog quiet label="Delete contract" title={`Delete ${contract.number}?`}
      description="The contract and its text are removed for good." action={deleteVendorContract.bind(null, contract.id, contract.revision)} />}
  </div>;
}

function TemplateFields({ template }: { template?: VendorContractTemplate }) {
  return <>
    <label className="field">Name<input name="name" required maxLength={120} defaultValue={template?.name} placeholder="Roofing subcontract" /></label>
    <label className="field">Wording<textarea name="body" required rows={10} maxLength={60000} defaultValue={template?.body} /></label>
  </>;
}

export function TemplateCard({ template, editable }: { template: VendorContractTemplate; editable: boolean }) {
  const [state, action, pending] = useActionState(saveVendorContractTemplate.bind(null, template.id), {});
  return <li><details className="tax-rate"><summary><strong>{template.name}</strong></summary>
    {editable ? <form action={action} className="form-stack">
      <TemplateFields template={template} />
      <Notice state={state} />
      <div className="form-actions"><Button disabled={pending}>{pending ? "Saving…" : "Save template"}</Button>
        <DeleteDialog quiet label="Delete template" title={`Delete ${template.name}?`} description="Contracts already written from it keep their own text."
          action={deleteVendorContractTemplate.bind(null, template.id)} /></div>
    </form> : <p className="delivery-text">{template.body}</p>}
  </details></li>;
}

export function NewTemplateForm() {
  const [state, action, pending] = useActionState(saveVendorContractTemplate.bind(null, null), {});
  return <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
    <TemplateFields />
    <Notice state={state} />
    <div><Button variant="primary" disabled={pending}>{pending ? "Adding…" : "Add template"}</Button></div>
  </form>;
}
