import Link from "@/platform/link";
import { Plus } from "lucide-react";
import { Panel } from "@/components/ui";
import { NewTemplateForm, TemplateCard } from "@/components/purchasing/vendor-contract-forms";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can } from "@/lib/crm";
import type { VendorContractTemplate } from "@/lib/vendor-contracts";

export const generateMetadata = translatedTitle("Subcontract templates");

export default async function VendorContractTemplates() {
  const t = await getT();
  const user = await requirePermission("purchasing.view");
  const { data, placeholders } = await crmApi<{ data: VendorContractTemplate[]; placeholders: string[] }>("/vendor-contract-templates");
  const editable = can(user, "purchasing.manage");
  return <>
    <Link href="/admin/vendor-contracts" className="back-link">{t("Back to subcontracts")}</Link>
    <div className="page-heading"><div><h1>{t("Subcontract templates")}</h1><p>{t("Reusable wording. These placeholders are filled in when you write a contract: {placeholders}.", { placeholders: placeholders.join(", ") })}</p></div></div>
    <div className="sales-settings-stack">
      <Panel className="sales-settings"><h2>{t("Templates")}</h2>
        {data.length ? <ul className="tax-rate-list">{data.map((template) => <TemplateCard key={template.id} template={template} editable={editable} />)}</ul> : <p className="muted">{t("No templates yet.")}</p>}
      </Panel>
      {editable && <Panel className="sales-settings"><h2><Plus size={17} aria-hidden="true" /> {t("Add a template")}</h2><NewTemplateForm /></Panel>}
    </div>
  </>;
}
