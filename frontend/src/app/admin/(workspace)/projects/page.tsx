import { TagFilter } from "@/components/tags/tag-filter";
import { tagParam } from "@/lib/record-tags";
import { can } from "@/lib/crm";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { crmApi, requireUser } from "@/lib/api";
import { pageNumber, type DeliveryPage, type Project } from "@/lib/delivery";
import { DeliveryPagination, Status } from "@/components/delivery/list";
import { Button, DataTable, Panel, buttonClass } from "@/components/ui";

export const metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string; tag?: string }> }) {
  const user = await requireUser("staff");
  const { page, q, tag } = await searchParams;
  const query: Record<string, string> = { q: typeof q === "string" ? q.slice(0, 120).trim() : "" };
  if (tagParam(tag)) query.tag = tagParam(tag);
  const result = await crmApi<DeliveryPage<Project>>(`/projects?${new URLSearchParams({ ...query, page: String(pageNumber(page)) })}`);
  return <><div className="page-heading"><div><h1>Projects</h1><p>Manage delivery, project teams, and customer visibility.</p></div>
    {can(user, "projects.manage") && <Link className={buttonClass({ variant: "primary" })} href="/admin/projects/new"><Plus size={17} /> New project</Link>}</div>
    <Panel>
      <form className="filter-bar" action="/admin/projects">
        <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">Search projects</span>
          <input name="q" defaultValue={query.q} maxLength={120} placeholder="Search projects…" /></label>
        <TagFilter list="project" value={query.tag ?? ""} />
        <Button type="submit">Search</Button>
        {(query.q || query.tag) && <Link href="/admin/projects" className={buttonClass({ variant: "ghost", className: "text-button" })}>Clear</Link>}
      </form>
      {result.data.length ? <DataTable label="Projects">
        <thead><tr><th scope="col">Project</th><th scope="col">Customer</th><th scope="col">Status</th><th scope="col">Tasks</th></tr></thead>
        <tbody>{result.data.map((project) => <tr key={project.id}>
          <th scope="row"><Link href={`/admin/projects/${project.id}`}>{project.name}</Link></th>
          <td>{project.customer_account.name}</td><td><Status value={project.status} /></td><td>{project.tasks_count}</td>
        </tr>)}</tbody>
      </DataTable> : <div className="empty-state"><h3>No projects found</h3><p>{query.q || query.tag ? "Try another search or tag." : "Projects you can access will appear here."}</p></div>}
      <DeliveryPagination result={result} href="/admin/projects" query={query} />
    </Panel>
  </>;
}
