import Link from "next/link";
import { ExternalLink, Paperclip, Search, UserRoundSearch } from "lucide-react";
import styles from "@/components/applicants/applicants.module.css";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { isStatus, statusLabels, statusPill, type ApplicationList } from "@/lib/job-applications";
import { formatDay } from "@/lib/sales";

export const metadata = { title: "Job applicants" };

/** People who applied through the public job application (legacy Recruitment). Team and payroll grant only. */
export default async function Applicants({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await requirePermission("hr.manage");
  const raw = await searchParams;
  const search = typeof raw.q === "string" ? raw.q.trim().slice(0, 100) : "";
  const status = isStatus(raw.status) ? raw.status : "";
  const page = Math.min(Math.max(Number.parseInt(raw.page ?? "1", 10) || 1, 1), 9999);
  const { data, meta } = await crmApi<ApplicationList>(`/job-applications?${new URLSearchParams({ ...(search && { q: search }), ...(status && { status }), page: String(page) })}`);
  const href = (next: { status?: string; page?: number }) => `/admin/applicants?${new URLSearchParams({ ...(search && { q: search }), ...((next.status ?? status) && { status: next.status ?? status }), ...(next.page && next.page > 1 && { page: String(next.page) }) })}`;
  const total = Object.values(meta.counts).reduce((sum, count) => sum + (count ?? 0), 0);
  return <>
    <div className="page-heading"><div><h1>Job applicants</h1><p>Applications from your public job form. Share the form link on job posts and your website.</p></div>
      <a className={buttonClass()} href="/forms/job-application" target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />Open the form</a></div>
    <form className="kb-search" role="search" action="/admin/applicants">
      {status && <input type="hidden" name="status" value={status} />}
      <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">Search applicants</span>
        <input name="q" type="search" defaultValue={search} placeholder="Search by name, phone, email or position" maxLength={100} /></label>
      <button className={buttonClass()}>Search</button>
    </form>
    <nav className={styles.filters} aria-label="Status">
      <Link className={buttonClass({ size: "compact" })} href={`/admin/applicants${search ? `?${new URLSearchParams({ q: search })}` : ""}`} aria-current={status ? undefined : "page"}>All ({total})</Link>
      {Object.entries(statusLabels).map(([value, label]) => <Link key={value} className={buttonClass({ size: "compact" })} href={href({ status: value })} aria-current={status === value ? "page" : undefined}>{label} ({meta.counts[value as keyof typeof meta.counts] ?? 0})</Link>)}
    </nav>
    {data.length === 0 ? <Panel className="empty-state"><UserRoundSearch size={24} aria-hidden="true" /><h2>{search || status ? "No applicants match" : "No applications yet"}</h2>
      <p>{search || status ? <Link href="/admin/applicants">Show every applicant</Link> : "When someone fills in the job application, they show up here."}</p></Panel>
      : <Panel><DataTable label="Job applicants"><thead><tr><th>Name</th><th>Position</th><th>Status</th><th>Applied</th></tr></thead>
        <tbody>{data.map((row) => <tr key={row.id}>
          <th scope="row"><Link href={`/admin/applicants/${row.id}`}>{row.name}</Link><div><small className="muted">{row.phone}</small></div></th>
          <td>{row.position}{row.files > 0 && <div><small className="muted"><Paperclip size={12} aria-hidden="true" /> {row.files} {row.files === 1 ? "file" : "files"}</small></div>}</td>
          <td><span className={`pill ${statusPill[row.status]}`}>{statusLabels[row.status]}</span>{row.rating && <div><small>{row.rating} of 5</small></div>}</td>
          <td>{formatDay(row.applied_at.slice(0, 10))}</td>
        </tr>)}</tbody></DataTable>
        {meta.last_page > 1 && <nav className="pager" aria-label="Pages">
          {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href({ page: meta.current_page - 1 })}>Previous</Link>}
          <span>Page {meta.current_page} of {meta.last_page}</span>
          {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href({ page: meta.current_page + 1 })}>Next</Link>}
        </nav>}
      </Panel>}
  </>;
}
