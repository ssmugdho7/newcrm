import { TicketList } from "@/components/support/ticket-list";
import type { TicketQuery } from "@/lib/support";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Support tickets");

export default async function Support({ searchParams }: { searchParams: Promise<TicketQuery> }) {
  return <TicketList area="customer" query={await searchParams} />;
}
