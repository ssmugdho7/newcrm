import { AnnouncementList } from "@/components/announcements/feed";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { Announcement } from "@/lib/announcements";

export const generateMetadata = translatedTitle("Announcements");

export default async function PortalAnnouncements() {
  await requireUser("customer");
  const t = await getT();
  const { data } = await crmApi<{ data: Announcement[] }>("/announcements");
  return <>
    <div className="page-heading"><div><h1>{t("Announcements")}</h1><p>{t("News from Smart Choice. Dismissed announcements stay here.")}</p></div></div>
    <AnnouncementList items={data} t={t} />
  </>;
}
