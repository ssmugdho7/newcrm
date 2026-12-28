import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { ArrowLeft } from "lucide-react";
import { AppointmentForm, type AppointmentOptions } from "@/components/follow-up/appointment-form";
import { ApiError, crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { Appointment } from "@/lib/follow-up";

export const generateMetadata = translatedTitle("Edit appointment");

export default async function EditAppointment({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requireUser("staff");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const [appointment, { data: options }] = await Promise.all([
    crmApi<{ data: Appointment }>(`/appointments/${id}`).then((r) => r.data).catch((error) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    }),
    crmApi<{ data: AppointmentOptions }>("/appointment-options"),
  ]);
  if (!appointment.can_edit) notFound();
  // Keep linked records selectable even when the option lists leave them out (closed leads, finished projects).
  if (appointment.project && !options.projects.some((p) => p.id === appointment.project!.id)) options.projects.push({ ...appointment.project, customer_account_id: appointment.customer?.id ?? 0 });
  if (appointment.lead && !options.leads.some((l) => l.id === appointment.lead!.id)) options.leads.push(appointment.lead);
  return <>
    <Link className="back-link" href={`/admin/calendar?appointment=${appointment.id}`}><ArrowLeft size={16} /> {t("Back to calendar")}</Link>
    <div className="page-heading"><div><h1>{t("Edit appointment")}</h1><p>{t("Times are Eastern (New York). Attendees hear about time changes and cancellations.")}</p></div></div>
    <AppointmentForm appointment={appointment} options={options} viewerId={user.id} />
  </>;
}
