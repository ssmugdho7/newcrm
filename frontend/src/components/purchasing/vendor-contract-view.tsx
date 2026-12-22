import { Panel } from "@/components/ui";
import { formatDay, usd } from "@/lib/sales";
import { useT } from "#use-t";

type Viewable = {
  body: string; value_cents: number; starts_on: string | null; ends_on: string | null; status: string;
  vendor_signer_name: string | null; vendor_signed_at: string | null; vendor_signature: string | null;
  company_signer_name: string | null; company_signed_at: string | null; company_signature: string | null;
};

/** Contract text as written (paragraphs and line breaks, never HTML) and both signatures. */
export function VendorContractBody({ contract, companyLabel = "Company", vendorLabel = "Subcontractor" }: { contract: Viewable; companyLabel?: string; vendorLabel?: string }) {
  const t = useT();
  const facts: [string, string][] = [];
  if (contract.value_cents) facts.push([t("Contract value"), usd(contract.value_cents)]);
  if (contract.starts_on || contract.ends_on) facts.push([t("Term"), `${contract.starts_on ? formatDay(contract.starts_on, undefined, t.locale) : "…"} – ${contract.ends_on ? formatDay(contract.ends_on, undefined, t.locale) : "…"}`]);
  const signatures = [
    { label: vendorLabel, name: contract.vendor_signer_name, at: contract.vendor_signed_at, image: contract.vendor_signature },
    { label: companyLabel, name: contract.company_signer_name, at: contract.company_signed_at, image: contract.company_signature },
  ].filter((signature) => signature.at);
  return <>
    {facts.length > 0 && <dl className="sales-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    <Panel className="agreement-text">
      {contract.body.split(/\n{2,}/).map((block, index) => <p key={index}>{block.split("\n").map((line, at) => <span key={at}>{at > 0 && <br />}{line}</span>)}</p>)}
    </Panel>
    {signatures.map((signature) => <Panel className="agreement-signed" key={signature.label}>
      <h2>{t("Signed for {label}", { label: t(signature.label) })}{signature.at && <> {t("on {date}", { date: formatDay(signature.at.slice(0, 10), undefined, t.locale) })}</>}</h2>
      {signature.name && <p>{t("By")} <strong>{signature.name}</strong></p>}
      {/* eslint-disable-next-line @next/next/no-img-element -- a stored data: URL, not an optimisable asset */}
      {signature.image && <img className="signature-image" src={signature.image} alt={t("Signature of {name}", { name: signature.name ?? signature.label })} />}
    </Panel>)}
  </>;
}
