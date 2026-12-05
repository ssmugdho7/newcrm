import Link from "next/link";
import { Brand } from "@/components/brand";
import { Panel, buttonClass } from "@/components/ui";

export const metadata = { title: "Document moved", robots: { index: false, follow: false } };

/** Legacy contract links from old emails. Contracts are not in the new CRM yet, so point people to the portal. */
export default function LegacyContract() {
  return <div className="portal"><main className="portal-main" id="main-content">
    <Brand />
    <Panel className="empty-state"><h1>This contract has moved</h1>
      <p>We moved to a new customer portal. Sign in to see your documents, or contact us and we’ll send you a copy.</p>
      <Link className={buttonClass({ variant: "primary" })} href="/sign-in">Sign in to the customer portal</Link></Panel>
  </main></div>;
}
