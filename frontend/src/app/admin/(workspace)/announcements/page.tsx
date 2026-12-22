import Link from "next/link";
import { Pencil, Plus } from "lucide-react";
import { AnnouncementList } from "@/components/announcements/feed";
import { buttonClass, DataTable, Panel } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { audienceLabel, type Announcement } from "@/lib/announcements";
import { formatDay } from "@/lib/sales";

export const generateMetadata = translatedTitle("Announcements");

/** Staff read their announcements here; administrators also write and manage them for staff and customers. */
export default async function Announcements() {
  const t = await getT();
  const user = await requireUser("staff");
  const admin = user.role === "admin";
  const [mine, all] = await Promise.all([
    crmApi<{ data: Announcement[] }>("/announcements").then((result) => result.data),
    admin ? crmApi<{ data: Announcement[] }>("/announcements/manage").then((result) => result.data) : Promise.resolve(null),
  ]);
  return <>
    <div className="page-heading"><div><h1>{t("Announcements")}</h1><p>{admin ? t("News for your team and your customers. Each person sees it until they dismiss it.") : t("News from your team. Dismissed announcements stay here.")}</p></div>
      {admin && <Link href="/admin/announcements/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New announcement")}</Link>}</div>
    {all && <Panel>
      <div className="panel-heading"><div><h2>{t("Manage")}</h2><p>{t("Every announcement, including the ones only customers see.")}</p></div></div>
      {all.length ? <DataTable label={t("All announcements")}>
        <thead><tr><th scope="col">{t("Title")}</th><th scope="col">{t("Shown to")}</th><th scope="col">{t("Posted")}</th><th scope="col">{t("Dismissed by")}</th><th scope="col"><span className="visually-hidden">{t("Actions")}</span></th></tr></thead>
        <tbody>{all.map((item) => <tr key={item.id}>
          <td><strong>{item.name}</strong></td>
          <td>{t(audienceLabel(item))}</td>
          <td>{item.created_at ? formatDay(item.created_at.slice(0, 10), undefined, t.locale) : "—"}</td>
          <td>{item.dismissals === 1 ? t("1 person") : t("{dismissals} people", { dismissals: item.dismissals ?? 0 })}</td>
          <td><Link className={buttonClass({ size: "compact" })} href={`/admin/announcements/${item.id}/edit`} aria-label={t("Edit “{name}”", { name: item.name })}><Pencil size={14} aria-hidden="true" />{t("Edit")}</Link></td>
        </tr>)}</tbody>
      </DataTable> : <p className="muted">{t("No announcements yet.")}</p>}
    </Panel>}
    {admin && <h2 className="kb-section-title">{t("What staff see")}</h2>}
    <AnnouncementList items={mine} />
  </>;
}
