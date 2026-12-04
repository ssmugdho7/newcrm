import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { LeadTable } from "@/components/lead-table";
import { crmApi, requireUser } from "@/lib/api";
import { isLeadStatus, leadStatuses, type Page, type Lead } from "@/lib/crm";

export const metadata = { title: "Leads" };
type Query = Record<string, string | string[] | undefined>;

export default async function Leads({ searchParams }: { searchParams: Promise<Query> }) {
  const user = await requireUser("staff");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100).trim() : "";
  const status = typeof params.status === "string" && isLeadStatus(params.status) ? params.status : "";
  const page = typeof params.page === "string" && /^\d{1,6}$/.test(params.page) ? Math.max(1, Number(params.page)) : 1;
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (status) query.set("status", status);
  function pageUrl(number: number) {
    const target = new URLSearchParams(query);
    if (number > 1) target.set("page", String(number));
    return "/admin/leads" + (target.size ? `?${target}` : "");
  }
  const apiQuery = new URLSearchParams(query);
  apiQuery.set("page", String(page));
  const { data, meta } = await crmApi<Page<Lead>>(`/leads?${apiQuery}`);
  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Pipeline</p><h1>Leads</h1><p>Find inquiries, review assignments and update progress.</p></div>
      <Link className={buttonClass({ variant: "primary" })} href="/admin/leads/new"><Plus size={18} /> New lead</Link>
    </div>
    {params.created === "1" && <p className="notice success" role="status">Lead created successfully.</p>}
    <Panel>
      <form action="/admin/leads" className="filter-bar">
        <label className="search-field"><Search size={18} /><span className="visually-hidden">Search leads</span><input name="q" defaultValue={q} placeholder="Search leads…" maxLength={100} /></label>
        <div className="field"><select name="status" aria-label="Filter by status" defaultValue={status}>
          <option value="">All statuses</option>
          {Object.entries(leadStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></div>
        <Button>Apply filters</Button>
        {(q || status) && <Link href="/admin/leads" className={buttonClass({ variant: "ghost", className: "text-button" })}>Clear</Link>}
      </form>
      <LeadTable leads={data} editable canDelete={user.role === "admin"} />
      <div className="table-footer"><span>{meta.total} {meta.total === 1 ? "lead" : "leads"}</span>
        {meta.last_page > 1 && <nav className="pager" aria-label="Lead pages">
          {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageUrl(meta.current_page - 1)}><ChevronLeft size={15} /> Previous</Link>}
          <span>Page {meta.current_page} of {meta.last_page}</span>
          {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageUrl(meta.current_page + 1)}>Next <ChevronRight size={15} /></Link>}
        </nav>}
      </div>
    </Panel>
  </>;
}
