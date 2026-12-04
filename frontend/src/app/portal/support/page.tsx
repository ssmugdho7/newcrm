import { TicketList } from "@/components/support/ticket-list";
import type { TicketQuery } from "@/lib/support";

export const metadata = { title: "Support tickets" };

export default async function Support({ searchParams }: { searchParams: Promise<TicketQuery> }) {
  return <TicketList area="customer" query={await searchParams} />;
}
