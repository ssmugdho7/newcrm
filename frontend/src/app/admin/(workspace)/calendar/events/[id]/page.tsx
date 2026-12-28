import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { ArrowLeft } from "lucide-react";
import { EventForm } from "@/components/follow-up/event-form";
import { ApiError, crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { CalendarEvent } from "@/lib/calendar-events";

export const generateMetadata = translatedTitle("Edit event");

export default async function EditEvent({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: CalendarEvent }>(`/calendar-events/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  if (!data.can_edit) notFound();
  return <>
    <Link className="back-link" href={`/admin/calendar?event=${data.id}`}><ArrowLeft size={16} /> {t("Back to calendar")}</Link>
    <div className="page-heading"><div><h1>{t("Edit event")}</h1><p>{t("Times are Eastern (New York).")}</p></div></div>
    <EventForm event={data} />
  </>;
}
