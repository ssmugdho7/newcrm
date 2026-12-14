import { TicketDetail } from "@/components/support/ticket-detail";
import type { TicketQuery } from "@/lib/support";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Support ticket");

export default async function SupportTicket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<TicketQuery> }) {
  return <TicketDetail area="customer" param={(await params).id} query={await searchParams} />;
}
