import Link from "next/link";
import { ChevronRight, Plus, Search } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import type { AgreementKind, AgreementTemplate } from "@/lib/agreements";

export const metadata = { title: "Contract templates" };

export default async function AgreementTemplates({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string; done?: string }> }) {
  await requirePermission("sales.view");
  const { kind: rawKind, q, done } = await searchParams;
  const kind: AgreementKind = rawKind === "proposal" ? "proposal" : "contract";
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const params = new URLSearchParams({ kind, ...(search ? { q: search } : {}) });
  const { data, can_manage: canManage } = await crmApi<{ data: AgreementTemplate[]; can_manage: boolean }>(`/agreement-templates?${params}`);
  return <>
    <Link href="/admin/agreements" className="back-link">Back to contracts and proposals</Link>
    <div className="page-heading"><div><h1>Templates</h1><p>Text you start contracts and proposals from. Preview one, then insert it while writing.</p></div>
      {canManage && <span className="heading-actions"><Link href={`/admin/agreements/templates/new?kind=${kind}`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />New {kind} template</Link></span>}</div>
    {done === "deleted" && <p className="notice success" role="status">Template deleted.</p>}
    <div className="filter-bar sales-filters">
      <nav className="segmented scroll-x" aria-label="Template kind">
        {(["contract", "proposal"] as const).map((key) => <Link key={key} href={`/admin/agreements/templates?kind=${key}`} className={key === kind ? "active" : undefined} aria-current={key === kind ? "page" : undefined}>{key === "contract" ? "Contracts" : "Proposals"}</Link>)}
      </nav>
      <form action="/admin/agreements/templates" className="search-inline">
        <input type="hidden" name="kind" value={kind} />
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search templates</span>
          <input name="q" defaultValue={search} placeholder="Search name or text…" maxLength={100} /></label>
        <Button type="submit" size="compact">Search</Button>
      </form>
    </div>
    <Panel className="work-panel">
      {data.length === 0 ? <p className="muted">{search ? "No template matches. Try other words." : `No ${kind} templates yet.`}</p>
        : <ul className="email-template-list">{data.map((template) => <li key={template.id}>
          <Link href={`/admin/agreements/templates/${template.id}`}>
            <span><strong>{template.name}</strong><small>{template.excerpt}</small></span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link></li>)}</ul>}
    </Panel>
  </>;
}
