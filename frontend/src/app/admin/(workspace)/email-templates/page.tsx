import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Panel } from "@/components/ui";
import { crmApi, requireAdmin } from "@/lib/api";
import type { EmailTemplateSummary } from "@/lib/email-templates";

export const metadata = { title: "Email wording" };

export default async function EmailTemplatesPage() {
  await requireAdmin();
  const { data } = await crmApi<{ data: EmailTemplateSummary[] }>("/email-templates");
  const groups = [...new Set(data.map(({ group }) => group))].map((group) => ({ group, templates: data.filter((item) => item.group === group) }));
  return <div className="delivery-stack">
    <div className="page-heading"><div><h1>Email wording</h1><p>Change what customers and new staff read in the emails the CRM sends. Each email starts with the standard wording until you change it. Customer emails also have Spanish wording, sent to contacts whose portal language is Spanish.</p></div></div>
    {groups.map(({ group, templates }) => <Panel className="work-panel" key={group} aria-labelledby={`emails-${group}`}>
      <h2 id={`emails-${group}`}>{group}</h2>
      <ul className="email-template-list">{templates.map((template) => <li key={template.key}>
        <Link href={`/admin/email-templates/${template.key}`}>
          <span><strong>{template.label}</strong><small>{template.description}</small></span>
          {template.customized && <span className="pill pill-won">Changed</span>}
          {template.customized_es && <span className="pill pill-won">Spanish changed</span>}
          <ChevronRight size={16} aria-hidden="true" />
        </Link></li>)}</ul>
    </Panel>)}
  </div>;
}
