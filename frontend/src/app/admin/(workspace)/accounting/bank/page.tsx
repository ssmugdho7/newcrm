import Link from "@/platform/link";
import { Inbox, Landmark, Search, Upload } from "lucide-react";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { ConnectBank, ConnectionRow, FeedSetup, FinishBankLink } from "@/components/accounting/bank-connect";
import { ConfirmAll, ReviewRow, SortedRow } from "@/components/accounting/bank-list";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { accountLabel, money } from "@/lib/accounting";
import { bankViews, feedName, type BankListing, type BankOverview, type BankView } from "@/lib/bank";
import { can } from "@/lib/crm";
import { formatDay, todayInNewYork } from "@/lib/sales";
import { requestTime, timeAgo } from "@/lib/work";

export const generateMetadata = translatedTitle("Bank feeds");
const notices: Record<string, string> = {
  feed: "Transactions are in. Sort them below.", "feed-soon": "Saved. The bank is still sending transactions: refresh in a few minutes.", disconnected: "Bank disconnected. Its transactions are still here.",
  sorted: "Sorted.", "left-out": "Left out of the books.", undone: "Back in the list to sort.",
};

export default async function BankFeeds({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission("accounting.view");
  const t = await getT();
  const raw = await searchParams;
  const { data: feeds, meta } = await crmApi<BankOverview>("/accounting/bank");
  const manage = can(user, "accounting.manage");
  const live = feeds.filter((feed) => feed.account);
  const waiting = feeds.filter((feed) => !feed.account);
  const feed = live.find((item) => String(item.id) === raw.feed) ?? live.find((item) => item.review_count > 0) ?? live[0];
  const view: BankView = raw.view === "sorted" || raw.view === "excluded" ? raw.view : "review";
  const q = (raw.q ?? "").trim().slice(0, 100);
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const listing = feed ? await crmApi<BankListing>(`/accounting/bank/transactions?${new URLSearchParams({ feed: String(feed.id), view, page, ...(q && { q }) })}`) : null;
  const href = (next: Record<string, string>) => `/admin/accounting/bank?${new URLSearchParams({ ...(feed && { feed: String(feed.id) }), ...(view !== "review" && { view }), ...(q && { q }), ...next })}`;
  const now = requestTime();
  const count = (value?: string) => value && /^\d{1,5}$/.test(value) ? Number(value) : 0;
  const notice = raw.saved === "file" ? [
    count(raw.added) === 1 ? t("1 new transaction.") : t("{count} new transactions.", { count: count(raw.added) }),
    count(raw.known) > 0 && t("{count} were already here.", { count: count(raw.known) }),
    count(raw.skipped) > 0 && t("{count} lines without a date or an amount were skipped.", { count: count(raw.skipped) }),
  ].filter(Boolean).join(" ") : raw.saved && t(notices[raw.saved]);
  return <div className="bank-page">
    <div className="page-heading"><div><h1>{t("Bank feeds")}</h1><p>{t("What your bank and cards show, sorted into your books.")}</p></div>
      <div className="heading-actions">
        {manage && <Link href="/admin/accounting/bank/import" className={buttonClass()}><Upload size={16} aria-hidden="true" />{t("Upload a statement")}</Link>}
        {meta.can_connect && (meta.plaid_ready ? <ConnectBank label={t("Connect a bank")} />
          : <Link href="/admin/addons#plaid-heading" className={buttonClass({ variant: "primary" })}><Landmark size={16} aria-hidden="true" />{t("Set up bank connections")}</Link>)}</div></div>
    <AccountingTabs current="/admin/accounting/bank" />
    {raw.linked === "1" && meta.can_connect && <FinishBankLink />}
    {notice && <p className="notice success" role="status">{notice}</p>}
    {meta.plaid_test_mode && <p className="notice warning">{t("Plaid is in test mode: only made-up banks can be connected.")}</p>}
    {waiting.length > 0 && (manage ? <Panel className="lead-form"><h2>{t("Choose where these go")}</h2>
      <p className="muted">{t("Nothing comes in from an account until you choose. Skip the ones that aren't for the business.")}</p>
      <ul className="bank-setups">{waiting.map((item) => <FeedSetup key={item.id} feed={item} accounts={meta.accounts} firstDay={`${todayInNewYork().slice(0, 7)}-01`} />)}</ul></Panel>
      : <p className="notice info">{waiting.length === 1 ? t("1 connected account is waiting for someone who keeps the books to choose where it goes.") : t("{count} connected accounts are waiting for someone who keeps the books to choose where they go.", { count: waiting.length })}</p>)}
    {live.length > 0 && <nav className="bank-feeds" aria-label={t("Bank accounts")}>{live.map((item) => <Link key={item.id} href={`/admin/accounting/bank?feed=${item.id}`} className="bank-feed" aria-current={item.id === feed?.id ? "page" : undefined}>
      <span className="bank-feed-name"><strong>{accountLabel(item.account!)}</strong>{item.review_count > 0 && <span className="pill pill-qualified">{t("{count} to sort", { count: item.review_count })}</span>}</span>
      <small className="muted">{item.connection_id ? feedName(item) : t("From uploaded statements")}{item.last_transaction_on ? ` · ${t("up to {date}", { date: formatDay(item.last_transaction_on, undefined, t.locale) })}` : ""}</small>
      <span className="bank-balances">{item.bank_balance_cents !== null && <span>{t("Bank")} <strong>{money(item.bank_balance_cents)}</strong></span>}<span>{t("Books")} <strong>{money(item.book_balance_cents ?? 0)}</strong></span></span>
    </Link>)}</nav>}
    {feed && listing && <Panel>
      <div className="bank-toolbar">
        <nav className="segmented scroll-x" aria-label={t("Show")}>{(Object.keys(bankViews) as BankView[]).map((key) => <Link key={key} href={`/admin/accounting/bank?feed=${feed.id}${key === "review" ? "" : `&view=${key}`}`} aria-current={key === view ? "page" : undefined}>
          {t(bankViews[key])}{key === "review" && feed.review_count > 0 && <span className="count">{feed.review_count}</span>}</Link>)}</nav>
        <form action="/admin/accounting/bank" className="bank-search" role="search"><input type="hidden" name="feed" value={feed.id} />{view !== "review" && <input type="hidden" name="view" value={view} />}
          <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search transactions")}</span><input name="q" defaultValue={q} maxLength={100} placeholder={t("Search name or amount…")} /></label>
          <button className="button secondary">{t("Search")}</button></form>
      </div>
      {view === "review" && manage && <ConfirmAll rows={listing.data} />}
      {listing.data.length ? <ul className="bank-rows">{listing.data.map((row) => view === "review"
        ? <ReviewRow key={row.id} row={row} accounts={listing.meta.accounts} manage={manage} /> : <SortedRow key={row.id} row={row} feedId={feed.id} manage={manage} />)}</ul>
        : <div className="empty-state"><Inbox size={28} /><h3>{t(q ? "Nothing matches" : view === "review" ? "All sorted" : "Nothing here yet")}</h3>
          <p>{t(q ? "Try part of the name, or the exact amount." : view === "review" ? "Every transaction from this account is in the books or left out." : view === "sorted" ? "Transactions you match or add show up here." : "Transactions you leave out show up here.")}</p></div>}
      {listing.meta.last_page > 1 && <nav className="table-footer" data-rows={listing.meta.total} data-pages={listing.meta.last_page} aria-label={t("Transaction pages")}>
        {listing.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href({ page: String(listing.meta.current_page - 1) })}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: listing.meta.current_page, last_page: listing.meta.last_page })}</span>
        {listing.meta.current_page < listing.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href({ page: String(listing.meta.current_page + 1) })}>{t("Next")}</Link>}</nav>}
    </Panel>}
    {!feeds.length && <Panel><div className="empty-state"><Landmark size={28} /><h3>{t("No bank transactions yet")}</h3>
      <p>{t(meta.plaid_ready ? "Connect your bank and new transactions arrive by themselves, or upload a statement file." : "Upload a CSV file from your bank to start now. To have transactions arrive by themselves, an administrator can connect Plaid.")}</p>
      {manage && <Link href="/admin/accounting/bank/import" className={buttonClass({ variant: "primary" })}><Upload size={16} aria-hidden="true" />{t("Upload a statement")}</Link>}</div></Panel>}
    {meta.connections.length > 0 && <Panel className="lead-form"><h2>{t("Connected banks")}</h2>
      <ul className="bank-connections">{meta.connections.map((connection) => <ConnectionRow key={connection.id} connection={connection} updated={connection.synced_at && timeAgo(connection.synced_at, now, t)} manage={manage} admin={meta.can_connect} />)}</ul></Panel>}
  </div>;
}
