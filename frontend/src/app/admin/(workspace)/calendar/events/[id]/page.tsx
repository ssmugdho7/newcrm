import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { EventForm } from "@/components/follow-up/event-form";
import { ApiError, crmApi, requireUser } from "@/lib/api";
import type { CalendarEvent } from "@/lib/calendar-events";

export const metadata = { title: "Edit event" };

export default async function EditEvent({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("staff");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: CalendarEvent }>(`/calendar-events/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  if (!data.can_edit) notFound();
  return <>
    <Link className="back-link" href={`/admin/calendar?event=${data.id}`}><ArrowLeft size={16} /> Back to calendar</Link>
    <div className="page-heading"><div><h1>Edit event</h1><p>Times are Eastern (New York).</p></div></div>
    <EventForm event={data} />
  </>;
}
