import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { DeleteSolarAnalysis, SolarContractForm, SolarProposalCard, SolarStep } from "@/components/solar/analysis-actions";
import { SolarReportBody } from "@/components/solar/solar-report";
import { Panel } from "@/components/ui";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { sourceLabel, type SolarAnalysis } from "@/lib/solar";

export const generateMetadata = translatedTitle("Solar analysis");

export default async function SolarAnalysisPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("solar.manage");
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const analysis = await crmApi<{ data: SolarAnalysis }>(`/solar/analyses/${id}`).then((response) => response.data).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const openProposal = analysis.proposals_list.some((proposal) => proposal.open);
  const facts: [string, string | null][] = [
    [t("Address"), analysis.address], [t("Email"), analysis.email], [t("Phone"), analysis.phone], [t("Utility"), analysis.utility],
    [t("Panel"), analysis.panel], [t("Inverter"), analysis.inverter], [t("Sized with"), sourceLabel(analysis.source) + (analysis.imagery_quality ? ` (${analysis.imagery_quality.toLowerCase()} imagery)` : "")],
    [t("Made by"), analysis.created_by ?? t("The public calculator")],
  ];
  return <div className="solar-page">
    <Link className="back-link" href="/admin/solar"><ArrowLeft size={16} aria-hidden="true" /> {t("All analyses")}</Link>
    <div className="page-heading"><div><p className="eyebrow">{t("Solar analysis")}</p><h1>{analysis.name}</h1><p>{analysis.address}</p></div>
      <a className="button secondary" href={analysis.report_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />{t("Customer report")}</a></div>
    {analysis.method === "google_solar" && analysis.source !== "google_solar" && <p className="notice" role="status">
      {analysis.google_enabled ? t("Google had no roof data for this address, so the quick estimate was used.") : t("Google roof data is off (no Google key under Add-ons), so the quick estimate was used.")}</p>}
    <div className="solar-columns">
      <Panel>
        <h2>{t("Customer")}</h2>
        <dl className="sales-facts">{facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {analysis.lead ? <p>{t("Lead:")} <Link href={`/admin/leads/${analysis.lead.id}`}>{analysis.lead.name}</Link></p>
          : analysis.customer ? <p>{t("Customer:")} <Link href={`/admin/customers/${analysis.customer.id}`}>{analysis.customer.name}</Link></p>
          : <SolarStep id={analysis.id} step="lead" />}
      </Panel>
      <Panel>
        <h2>{t("Proposal and contract")}</h2>
        {!openProposal && <SolarStep id={analysis.id} step="proposal" />}
        {analysis.contracts.length > 0 && <ul className="solar-list">{analysis.contracts.map((contract) => <li key={contract.id}>
          <Link href={`/admin/contracts/${contract.id}`}>{contract.number} {contract.title}</Link> <span className="pill">{contract.status}</span></li>)}</ul>}
        {analysis.can_make_contracts ? (analysis.templates.length ? <SolarContractForm id={analysis.id} templates={analysis.templates} />
          : <p className="muted">{t("Add a contract template in Contracts to make a solar contract from it. Solar merge fields fill in the system size, price and savings.")}</p>)
          : <p className="muted">{t("Making contracts needs the Sales grant.")}</p>}
      </Panel>
    </div>
    {analysis.proposals_list.length > 0 && <Panel><h2>{t("Proposals")}</h2>
      <div className="solar-proposals">{analysis.proposals_list.map((proposal) => <SolarProposalCard key={proposal.id} proposal={proposal} analysisId={analysis.id} email={analysis.email} />)}</div>
    </Panel>}
    <Panel><h2>{t("The numbers")}</h2><SolarReportBody report={analysis} t={t} /></Panel>
    <Panel><h2>{t("Delete")}</h2><p className="muted">{t("Removes this analysis and its proposals. They can't be brought back.")}</p><DeleteSolarAnalysis id={analysis.id} name={analysis.name} /></Panel>
  </div>;
}
