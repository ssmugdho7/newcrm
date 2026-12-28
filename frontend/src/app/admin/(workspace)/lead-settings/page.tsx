import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { Panel } from "@/components/ui";
import { LeadOptionList } from "@/components/lead-options";
import { getT, requireAdmin, translatedTitle } from "@/lib/api";
import { leadCatalog } from "@/lib/leads-server";

export const generateMetadata = translatedTitle("Lead statuses and sources");

export default async function LeadSettings() {
  const t = await getT();
  await requireAdmin();
  const catalog = await leadCatalog();
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> {t("Back to leads")}</Link>
    <div className="page-heading"><div><h1>{t("Lead statuses and sources")}</h1>
      <p>{t("Rename, recolour or add the stages and sources your team uses. Won and Lost always exist because conversion and the overview rely on them.")}</p></div></div>
    <div className="profile-grid">
      <Panel className="profile-card" aria-labelledby="statuses-heading"><h2 id="statuses-heading">{t("Statuses")}</h2><LeadOptionList kind="statuses" options={catalog.statuses} /></Panel>
      <Panel className="profile-card" aria-labelledby="sources-heading"><h2 id="sources-heading">{t("Sources")}</h2><LeadOptionList kind="sources" options={catalog.sources} /></Panel>
    </div>
  </>;
}
