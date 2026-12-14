import Link from "next/link";
import { JournalForm } from "@/components/accounting/journal-form";
import { crmApi, requirePermission } from "@/lib/api";
import type { ChartOfAccounts } from "@/lib/accounting";

export const metadata = { title: "New journal entry" };

export default async function NewEntry({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  await requirePermission("accounting.manage");
  const kind = (await searchParams).kind === "transfer" ? "transfer" : "journal";
  const { data, meta } = await crmApi<ChartOfAccounts>("/accounting/accounts");
  return <>
    <div className="page-heading"><div><h1>{kind === "transfer" ? "Transfer between accounts" : "New journal entry"}</h1>
      <p>{kind === "transfer" ? "Move money from one account to another, such as cash into the bank." : "For anything that doesn't come from an invoice, payment or expense: opening balances, loans, owner draws, corrections."}</p></div></div>
    <nav className="segmented" aria-label="Entry kind">
      <Link href="/admin/accounting/journal/new" className={kind === "journal" ? "active" : undefined} aria-current={kind === "journal" ? "page" : undefined}>Journal entry</Link>
      <Link href="/admin/accounting/journal/new?kind=transfer" className={kind === "transfer" ? "active" : undefined} aria-current={kind === "transfer" ? "page" : undefined}>Transfer</Link>
    </nav>
    <JournalForm key={kind} kind={kind} accounts={data} groups={meta.groups} />
  </>;
}
