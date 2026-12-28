import Link from "@/platform/link";
import { ChevronRight } from "lucide-react";
import { Panel } from "@/components/ui";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import type { EmailTemplateSummary } from "@/lib/email-templates";

export const generateMetadata = translatedTitle("Email wording");

export default async function EmailTemplatesPage() {
  const t = await getT();
  await requireAdmin();
  const { data } = await crmApi<{ data: EmailTemplateSummary[] }>("/email-templates");
  const groups = [...new Set(data.map(({ group }) => group))].map((group) => ({ group, templates: data.filter((item) => item.group === group) }));
  return <div className="delivery-stack">
    <div className="page-heading"><div><h1>{t("Email wording")}</h1><p>{t("Change what customers and new staff read in the emails the CRM sends. Each email starts with the standard wording until you change it. Each one also has Spanish wording, sent to people whose language is Spanish.")}</p></div></div>
    {groups.map(({ group, templates }) => <Panel className="work-panel" key={group} aria-labelledby={`emails-${group}`}>
      <h2 id={`emails-${group}`}>{t(group)}</h2>
      <ul className="email-template-list">{templates.map((template) => <li key={template.key}>
        <Link href={`/admin/email-templates/${template.key}`}>
          <span><strong>{t(template.label)}</strong><small>{t(template.description)}</small></span>
          {template.customized && <span className="pill pill-won">{t("Changed")}</span>}
          {template.customized_es && <span className="pill pill-won">{t("Spanish changed")}</span>}
          <ChevronRight size={16} aria-hidden="true" />
        </Link></li>)}</ul>
    </Panel>)}
  </div>;
}
