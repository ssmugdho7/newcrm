import Link from "@/platform/link";
import { AnnouncementForm } from "@/components/announcements/announcement-form";
import { getT, requireAdmin, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("New announcement");

export default async function NewAnnouncement() {
  const t = await getT();
  await requireAdmin();
  return <>
    <Link href="/admin/announcements" className="back-link">{t("Back to announcements")}</Link>
    <div className="page-heading"><div><h1>{t("New announcement")}</h1><p>{t("It appears on the overview or portal home of everyone you choose as soon as you publish.")}</p></div></div>
    <AnnouncementForm />
  </>;
}
