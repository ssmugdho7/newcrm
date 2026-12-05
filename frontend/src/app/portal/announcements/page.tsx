import { AnnouncementList } from "@/components/announcements/feed";
import { crmApi, requireUser } from "@/lib/api";
import type { Announcement } from "@/lib/announcements";

export const metadata = { title: "Announcements" };

export default async function PortalAnnouncements() {
  await requireUser("customer");
  const { data } = await crmApi<{ data: Announcement[] }>("/announcements");
  return <>
    <div className="page-heading"><div><h1>Announcements</h1><p>News from Smart Choice. Dismissed announcements stay here.</p></div></div>
    <AnnouncementList items={data} />
  </>;
}
