import { TicketDetail } from "@/components/support/ticket-detail";
import type { TicketQuery } from "@/lib/support";

export const metadata = { title: "Support ticket" };

export default async function SupportTicket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<TicketQuery> }) {
  return <TicketDetail area="staff" param={(await params).id} query={await searchParams} />;
}
