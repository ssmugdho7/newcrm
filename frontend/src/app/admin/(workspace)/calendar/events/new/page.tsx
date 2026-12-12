import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { EventForm } from "@/components/follow-up/event-form";
import { requireUser } from "@/lib/api";

export const metadata = { title: "Add event" };

export default async function NewEvent({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireUser("staff");
  const query = await searchParams;
  const date = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : undefined;
  return <>
    <Link className="back-link" href={date ? `/admin/calendar?day=${date}` : "/admin/calendar"}><ArrowLeft size={16} /> Back to calendar</Link>
    <div className="page-heading"><div><h1>Add event</h1><p>A personal entry on your calendar. Times are Eastern (New York).</p></div></div>
    <EventForm date={date} />
  </>;
}
