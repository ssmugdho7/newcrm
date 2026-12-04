import Link from "next/link";
import { ArrowRight, CalendarDays, FileText, Files, FolderOpen, HardHat, Headphones, LogOut } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { Brand } from "@/components/brand";
import { crmApi, requireUser } from "@/lib/api";
import { signOut } from "@/lib/actions";
import { formatDate, type Project, type Page } from "@/lib/crm";

export const metadata = { title: "Customer portal" };
const projectStatuses: Record<string, string> = { planning: "Planning", in_progress: "In progress", completed: "Completed" };

export default async function Portal({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireUser("customer");
  const { page } = await searchParams;
  const pageNumber = page && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const { data, meta } = await crmApi<{ data: Project[]; meta?: Page<Project>["meta"] }>(`/portal/projects?page=${pageNumber}`);
  return <div className="portal">
    <header className="portal-header"><Brand /><form action={signOut.bind(null, "customer")}>
      <Button><LogOut size={17} /> Sign out</Button></form>
    </header>
    <main className="portal-main" id="main-content">
      <div className="overview-banner">
        <div><p className="eyebrow">Customer portal</p><h1>Welcome, {user.name.split(/\s+/)[0]}</h1><p>See the latest status of your Smart Choice projects.</p></div>
        <HardHat size={52} className="portal-banner-icon" aria-hidden="true" />
      </div>
      <div className="page-heading"><div><h2>Your projects</h2></div><nav aria-label="Customer workspace" className="portal-actions"><Link href="/portal/documents" className={buttonClass()}><FileText size={16} />Documents</Link><Link href="/portal/files" className={buttonClass()}><Files size={16} />Files</Link><Link href="/portal/support" className={buttonClass()}><Headphones size={16} />Support</Link></nav></div>
      {data.length ? <div className="project-grid">{data.map((project) => <article className="panel project-card" key={project.id}>
        <div className="project-top"><span className="metric-icon blue"><FolderOpen size={19} /></span>
          <span className={`pill pill-${project.status}`}>{projectStatuses[project.status] ?? project.status}</span></div>
        <h3>{project.name}</h3>{project.summary && <p>{project.summary}</p>}
        <small><CalendarDays size={15} /> Updated {formatDate(project.updated_at)}</small><Link className="project-link" href={`/portal/projects/${project.id}`}>View project <ArrowRight size={15} /></Link>
      </article>)}</div> : <Panel className="empty-state"><FolderOpen size={28} /><h3>No projects yet</h3><p>Your projects will appear here once they’re available to your account.</p></Panel>}
      {meta && meta.last_page > 1 && <nav className="pager portal-pager" aria-label="Project pages">
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={`/portal?page=${meta.current_page - 1}`}>Previous</Link>}
        <span>Page {meta.current_page} of {meta.last_page}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={`/portal?page=${meta.current_page + 1}`}>Next</Link>}
      </nav>}
    </main>
  </div>;
}
