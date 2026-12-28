import Link from "@/platform/link";
import { Search, Settings, Sun } from "lucide-react";
import { SolarAnalysisForm } from "@/components/solar/analysis-form";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { Lead, Page } from "@/lib/crm";
import { dollars, sourceLabel, type SolarSettingsPage, type SolarSummary } from "@/lib/solar";

export const generateMetadata = translatedTitle("Solar");
const statusLabels: Record<string, string> = { draft: "Draft", lead_created: "Lead", proposal: "Proposal", contract: "Contract" };

/** Solar analyses (legacy Solar Pro): size a system for an address, then a proposal and a contract. */
export default async function SolarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  await requirePermission("solar.manage");
  const raw = await searchParams;
  const q = (raw.q ?? "").trim().slice(0, 100);
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const leadId = raw.lead && /^\d{1,9}$/.test(raw.lead) ? Number(raw.lead) : null;
  const [{ data, meta }, setup, lead] = await Promise.all([
    crmApi<Page<SolarSummary>>(`/solar/analyses?${new URLSearchParams({ ...(q ? { q } : {}), page })}`),
    crmApi<{ data: SolarSettingsPage }>("/solar/settings").then((response) => response.data),
    leadId ? crmApi<{ data: Lead }>(`/leads/${leadId}`).then((response) => response.data).catch(() => null) : Promise.resolve(null),
  ]);
  const [first, ...rest] = (lead?.name ?? "").trim().split(/\s+/);
  const prefill = lead ? { first_name: first, last_name: rest.join(" "), email: lead.email, phone: lead.phone, address: lead.address, city: lead.city, state: lead.state, zip: lead.zip } : {};
  const pageHref = (next: number) => `/admin/solar?${new URLSearchParams({ ...(q ? { q } : {}), page: String(next) })}`;
  return <div className="solar-page">
    <div className="page-heading"><div><h1>{t("Solar")}</h1><p>{t("Size a solar system for a home, show the savings, then send a proposal and a contract.")}</p></div>
      <Link href="/admin/solar/settings" className={buttonClass()}><Settings size={16} aria-hidden="true" />{t("Solar settings")}</Link></div>
    {raw.deleted && <p className="notice success" role="status">{t("Analysis deleted.")}</p>}
    <Panel className="lead-form">
      <h2>{lead ? t("New analysis for {name}", { name: lead.name }) : t("New analysis")}</h2>
      {lead && <p className="muted">{t("It will be linked to the lead")} <Link href={`/admin/leads/${lead.id}`}>{lead.name}</Link>.</p>}
      <SolarAnalysisForm leadId={lead?.id ?? null} prefill={prefill} equipment={setup.equipment} utilities={setup.utilities.filter((utility) => utility.active)}
        googleEnabled={setup.google_enabled} defaultState={String(setup.settings.default_state ?? "")} defaultWatts={Number(setup.settings.default_panel_watts ?? 440)} />
    </Panel>
    <Panel>
      <h2>{t("Analyses")}</h2>
      <form className="filter-bar" action="/admin/solar">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search analyses")}</span><input name="q" defaultValue={q} placeholder={t("Search name, address, city or email…")} maxLength={100} /></label>
        <button className="button secondary">{t("Search")}</button>
        {q && <Link href="/admin/solar" className="button ghost">{t("Clear")}</Link>}
      </form>
      {data.length ? <DataTable label={t("Solar analyses")}><thead><tr><th>{t("Home")}</th><th>{t("System")}</th><th>{t("Status")}</th><th className="numeric">{t("Price")}</th></tr></thead>
        <tbody>{data.map((analysis) => <tr key={analysis.id}>
          <th scope="row"><Link href={`/admin/solar/${analysis.id}`}>{analysis.name}</Link><div><small>{analysis.address}</small></div></th>
          <td>{t("{system_kw} kW, {panel_count} panels", { system_kw: analysis.system_kw.toLocaleString("en-US", { maximumFractionDigits: 2 }), panel_count: analysis.panel_count })}<div><small>{t(sourceLabel(analysis.source))} · {t("{offset_pct}% of use", { offset_pct: Math.round(analysis.offset_pct) })}</small></div></td>
          <td><span className="pill">{t(statusLabels[analysis.status] ?? analysis.status)}</span>{analysis.lead && <div><small>{t("Lead: {name}", { name: analysis.lead.name })}</small></div>}
            {analysis.customer && <div><small>{t("Customer: {name}", { name: analysis.customer.name })}</small></div>}</td>
          <td className="numeric"><strong>{dollars(analysis.price_cents)}</strong></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><Sun size={28} aria-hidden="true" /><h3>{q ? t("No analyses match") : t("No solar analyses yet")}</h3><p>{q ? t("Try another search.") : t("Run one above, or turn on the public calculator in Solar settings.")}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" data-rows={meta.total} data-pages={meta.last_page} aria-label={t("Analysis pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: meta.current_page, last_page: meta.last_page })}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>{t("Next")}</Link>}
      </nav>}
    </Panel>
  </div>;
}
