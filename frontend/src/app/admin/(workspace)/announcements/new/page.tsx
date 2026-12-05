import Link from "next/link";
import { AnnouncementForm } from "@/components/announcements/announcement-form";
import { requireAdmin } from "@/lib/api";

export const metadata = { title: "New announcement" };

export default async function NewAnnouncement() {
  await requireAdmin();
  return <>
    <Link href="/admin/announcements" className="back-link">Back to announcements</Link>
    <div className="page-heading"><div><h1>New announcement</h1><p>It appears on the overview or portal home of everyone you choose as soon as you publish.</p></div></div>
    <AnnouncementForm />
  </>;
}
