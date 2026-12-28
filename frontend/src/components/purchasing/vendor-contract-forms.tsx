"use client";
import Link from "@/platform/link";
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
import { useT } from "@/components/i18n-provider";

function Notice({ state }: { state: ContractState }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

/** New contract (pick a subcontractor and, optionally, a template) or edit a draft. */
export function VendorContractForm({ contract, options, vendorId }: { contract?: VendorContract; options?: VendorContractOptions; vendorId?: number | null }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveVendorContract.bind(null, contract?.id ?? null, contract?.revision ?? null), {});
  const projects = options?.projects ?? (contract?.project ? [contract.project] : []);
  return <form action={action} className="form-stack">
    {!contract && options && <div className="form-grid">
      <label className="field">{t("Subcontractor or supplier")}<select name="vendor_id" required defaultValue={vendorId ?? ""}>
        <option value="" disabled>{t("Choose…")}</option>{options.vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}
      </select></label>
      <label className="field">{t("Start from a template (optional)")}<select name="template_id" defaultValue="">
        <option value="">{t("No template")}</option>{options.templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
      </select></label>
    </div>}
    <label className="field">{t("Title")}<input name="title" required maxLength={180} defaultValue={contract?.title} placeholder={t("Roof labor, Harbor project")} /></label>
    <div className="form-grid">
      <label className="field">{t("Project (optional)")}<select name="project_id" defaultValue={contract?.project?.id ?? ""}>
        <option value="">{t("No project")}</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select></label>
      <label className="field">{t("Contract value (USD)")}<input name="value" inputMode="decimal" maxLength={14} defaultValue={contract ? (contract.value_cents / 100).toFixed(2) : ""} placeholder="0.00" /></label>
      <label className="field">{t("Starts")}<input name="starts_on" type="date" defaultValue={contract?.starts_on ?? ""} /></label>
      <label className="field">{t("Ends")}<input name="ends_on" type="date" defaultValue={contract?.ends_on ?? ""} /></label>
    </div>
    <label className="field">{t("Terms")}<textarea name="body" rows={12} maxLength={60000} defaultValue={contract?.body}
      placeholder={contract ? undefined : t("Type the terms, or leave this empty to use the template's wording.")} aria-describedby="contract-terms-help" /></label>
    {!contract && options && <p className="muted" id="contract-terms-help">{t("Templates fill in {placeholders}.", { placeholders: options.placeholders.join(", ") })}</p>}
    <Notice state={state} />
    <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : contract ? t("Save draft") : t("Create draft")}</Button>
      {!contract && <Link className={buttonClass()} href="/admin/vendor-contracts">{t("Cancel")}</Link>}</div>
  </form>;
}

function Transition({ contract, action, label, variant = "secondary", email = false }: { contract: VendorContract; action: "send" | "withdraw"; label: string; variant?: "primary" | "secondary"; email?: boolean }) {
  const t = useT();
  const [state, submit, pending] = useActionState(transitionVendorContract.bind(null, contract.id, contract.revision, action), {});
  return <form action={submit} className="form-stack">
    {email && <label className="checkbox-row" htmlFor="contract-email"><input id="contract-email" type="checkbox" name="email" defaultChecked={Boolean(contract.vendor_email)} disabled={!contract.vendor_email} />
      {contract.vendor_email ? t("Email the link to {vendor_email}", { vendor_email: contract.vendor_email }) : t("No email on file for this vendor; share the link yourself")}</label>}
    <Notice state={state} />
    <div><Button variant={variant} disabled={pending}>{action === "send" && <Send size={15} aria-hidden="true" />}{pending ? t("Working…") : label}</Button></div>
  </form>;
}

export function CopyLink({ path, label }: { path: string; label?: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  return <div className="copy-link">
    <label className="field">{label ?? t("Signing link")}<input readOnly value={url} onFocus={(event) => event.currentTarget.select()} /></label>
    <Button type="button" size="compact" onClick={() => { void navigator.clipboard?.writeText(url).then(() => setCopied(true)); }}><Copy size={15} aria-hidden="true" />{copied ? t("Copied") : t("Copy link")}</Button>
  </div>;
}

/** Send, withdraw, cancel, countersign and delete, depending on where the contract is. */
export function VendorContractActions({ contract }: { contract: VendorContract }) {
  const t = useT();
  const [signState, sign, signing] = useActionState(countersignVendorContract.bind(null, contract.id, contract.revision), {});
  const [signature, setSignature] = useState("");
  const canCountersign = (contract.status === "sent" || contract.status === "signed") && !contract.company_signed_at;
  return <div className="form-stack">
    {contract.status === "draft" && <Transition contract={contract} action="send" label={t("Send for signature")} variant="primary" email />}
    {contract.public_path && contract.status === "sent" && <CopyLink path={contract.public_path} />}
    {contract.status === "sent" && <Transition contract={contract} action="withdraw" label={t("Withdraw to edit")} />}
    {canCountersign && <Panel className="agreement-sign"><h2><PenLine size={18} aria-hidden="true" /> {t("Countersign for the company")}</h2>
      <form action={sign} className="form-stack">
        <input type="hidden" name="signature" value={signature} />
        <label className="field">{t("Your full name")}<input name="name" required maxLength={120} autoComplete="name" /></label>
        <div className="field"><span>{t("Signature")}</span><SignaturePad onChange={setSignature} /></div>
        <Notice state={signState} />
        <div><Button variant="primary" disabled={signing || !signature}>{signing ? t("Signing…") : t("Countersign")}</Button></div>
      </form></Panel>}
    {["draft", "sent", "signed"].includes(contract.status) && <DeleteDialog quiet label={t("Cancel contract")} submitLabel={t("Cancel contract")} title={t("Cancel {number}?", { number: contract.number })}
      description={t("The signing link stops working and the contract is kept as cancelled.")} action={transitionVendorContract.bind(null, contract.id, contract.revision, "cancel")} />}
    {["draft", "cancelled", "declined"].includes(contract.status) && !contract.vendor_signed_at && <DeleteDialog quiet label={t("Delete contract")} title={t("Delete {number}?", { number: contract.number })}
      description={t("The contract and its text are removed for good.")} action={deleteVendorContract.bind(null, contract.id, contract.revision)} />}
  </div>;
}

function TemplateFields({ template }: { template?: VendorContractTemplate }) {
  const t = useT();
  return <>
    <label className="field">{t("Name")}<input name="name" required maxLength={120} defaultValue={template?.name} placeholder={t("Roofing subcontract")} /></label>
    <label className="field">{t("Wording")}<textarea name="body" required rows={10} maxLength={60000} defaultValue={template?.body} /></label>
  </>;
}

export function TemplateCard({ template, editable }: { template: VendorContractTemplate; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveVendorContractTemplate.bind(null, template.id), {});
  return <li><details className="tax-rate"><summary><strong>{template.name}</strong></summary>
    {editable ? <form action={action} className="form-stack">
      <TemplateFields template={template} />
      <Notice state={state} />
      <div className="form-actions"><Button disabled={pending}>{pending ? t("Saving…") : t("Save template")}</Button>
        <DeleteDialog quiet label={t("Delete template")} title={t("Delete {name}?", { name: template.name })} description={t("Contracts already written from it keep their own text.")}
          action={deleteVendorContractTemplate.bind(null, template.id)} /></div>
    </form> : <p className="delivery-text">{template.body}</p>}
  </details></li>;
}

export function NewTemplateForm() {
  const t = useT();
  const [state, action, pending] = useActionState(saveVendorContractTemplate.bind(null, null), {});
  return <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
    <TemplateFields />
    <Notice state={state} />
    <div><Button variant="primary" disabled={pending}>{pending ? t("Adding…") : t("Add template")}</Button></div>
  </form>;
}
