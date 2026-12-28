import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { AnnouncementForm } from "@/components/announcements/announcement-form";
import { ApiError, crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import type { Announcement } from "@/lib/announcements";

export const generateMetadata = translatedTitle("Edit announcement");

export default async function EditAnnouncement({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requireAdmin();
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: Announcement }>(`/announcements/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <Link href="/admin/announcements" className="back-link">{t("Back to announcements")}</Link>
    <div className="page-heading"><div><h1>{t("Edit announcement")}</h1><p>{data.dismissals === 1 ? t("1 person has dismissed it.") : t("{dismissals} people have dismissed it.", { dismissals: data.dismissals ?? 0 })}</p></div></div>
    <AnnouncementForm announcement={data} />
  </>;
}
