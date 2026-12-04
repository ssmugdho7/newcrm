import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AppointmentForm, type AppointmentOptions } from "@/components/follow-up/appointment-form";
import { crmApi, requireUser } from "@/lib/api";

export const metadata = { title: "Book appointment" };

const id = (value?: string) => (value && /^\d{1,15}$/.test(value) ? value : undefined);

export default async function NewAppointment({ searchParams }: { searchParams: Promise<{ date?: string; project?: string; lead?: string; customer?: string }> }) {
  const user = await requireUser("staff");
  const query = await searchParams;
  const { data: options } = await crmApi<{ data: AppointmentOptions }>("/appointment-options");
  const date = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : undefined;
  return <>
    <Link className="back-link" href={date ? `/admin/calendar?day=${date}` : "/admin/calendar"}><ArrowLeft size={16} /> Back to calendar</Link>
    <div className="page-heading"><div><h1>Book appointment</h1><p>Times are Eastern (New York).</p></div></div>
    <AppointmentForm options={options} viewerId={user.id}
      defaults={{ starts_at: date ? `${date}T09:00` : undefined, ends_at: date ? `${date}T10:00` : undefined, project: id(query.project), lead: id(query.lead), customer: id(query.customer) }} />
  </>;
}
