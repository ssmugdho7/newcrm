import Link from "@/platform/link";
import { redirect } from "@/platform/navigation";
import { Trash2 } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { RestoreButton } from "@/components/restore-button";
import { ApiError, crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import { formatDate, type Page } from "@/lib/crm";

export const generateMetadata = translatedTitle("Trash");

type DeletedRecord = { id: number; title: string; type: string; deleted_by: string | null; deleted_at: string };
type TrashPage = Page<DeletedRecord> & { types: { value: string; label: string }[] };

export default async function Trash({ searchParams }: { searchParams: Promise<{ type?: string; page?: string }> }) {
  const t = await getT();
  await requireAdmin();
  const { type, page } = await searchParams;
  const filter = typeof type === "string" && /^[a-z-]{1,40}$/.test(type) ? type : undefined;
  const pageNumber = typeof page === "string" && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const query = new URLSearchParams({ page: String(pageNumber) });
  if (filter) query.set("type", filter);
  const { data, meta, types } = await crmApi<TrashPage>(`/trash?${query}`).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 422) redirect("/admin/trash");
    throw error;
  });
  const active = filter ?? "lead"; // What the API lists when no type is chosen.
  function pageUrl(number: number) {
    const query = new URLSearchParams({ page: String(number) });
    if (active) query.set("type", active);
    return `/admin/trash?${query}`;
  }

  return <>
    <div className="page-heading"><div><p className="eyebrow">{t("Administration")}</p><h1>{t("Trash")}</h1>
      <p>{t("Restore deleted CRM records to their original workspace.")}</p></div></div>
    <Panel>
      {types.length > 1 && <nav className="filter-bar" aria-label={t("Record types")}>
        {types.map((type) => <Link key={type.value} href={`/admin/trash?type=${type.value}`}
          className={buttonClass({ variant: type.value === active ? "primary" : "secondary" })} aria-current={type.value === active ? "page" : undefined}>{t(type.label)}</Link>)}
      </nav>}
      {data.length ? <DataTable label={t("Deleted CRM records")}>
        <thead><tr><th scope="col">{t("Record")}</th><th scope="col">{t("Deleted")}</th><th scope="col">{t("Deleted by")}</th><th scope="col">{t("Action")}</th></tr></thead>
        <tbody>{data.map((record) => <tr key={record.id}>
          <th scope="row">{record.title}</th><td>{formatDate(record.deleted_at, t.locale)}</td><td>{record.deleted_by ?? t("Unknown")}</td>
          <td><RestoreButton type={record.type} id={record.id} title={record.title} /></td>
        </tr>)}</tbody>
      </DataTable> : <div className="empty-state"><Trash2 size={25} /><h2>{t("Nothing here")}</h2><p>{t("Deleted records of this type will appear here.")}</p></div>}
      {(meta.total > 0 || meta.current_page > 1) && <div className="table-footer">
        <span>{meta.total} {meta.total === 1 ? t("record") : t("records")}</span>
        <nav className="pager" aria-label={t("Trash pages")}>
          {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageUrl(Math.min(meta.current_page - 1, meta.last_page))}>{t("Previous")}</Link>}
          {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageUrl(meta.current_page + 1)}>{t("Next")}</Link>}
        </nav>
      </div>}
    </Panel>
  </>;
}
