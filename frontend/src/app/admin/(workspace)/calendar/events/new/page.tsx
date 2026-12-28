import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { EventForm } from "@/components/follow-up/event-form";
import { getT, requireUser, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Add event");

export default async function NewEvent({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const query = await searchParams;
  const date = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : undefined;
  return <>
    <Link className="back-link" href={date ? `/admin/calendar?day=${date}` : "/admin/calendar"}><ArrowLeft size={16} /> {t("Back to calendar")}</Link>
    <div className="page-heading"><div><h1>{t("Add event")}</h1><p>{t("A personal entry on your calendar. Times are Eastern (New York).")}</p></div></div>
    <EventForm date={date} />
  </>;
}
