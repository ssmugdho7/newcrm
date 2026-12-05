import Link from "next/link";
import { notFound } from "next/navigation";
import { AnnouncementForm } from "@/components/announcements/announcement-form";
import { ApiError, crmApi, requireAdmin } from "@/lib/api";
import type { Announcement } from "@/lib/announcements";

export const metadata = { title: "Edit announcement" };

export default async function EditAnnouncement({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: Announcement }>(`/announcements/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <Link href="/admin/announcements" className="back-link">Back to announcements</Link>
    <div className="page-heading"><div><h1>Edit announcement</h1><p>{data.dismissals === 1 ? "1 person has" : `${data.dismissals ?? 0} people have`} dismissed it.</p></div></div>
    <AnnouncementForm announcement={data} />
  </>;
}
