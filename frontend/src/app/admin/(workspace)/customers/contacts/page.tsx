import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { ArrowLeft, ContactRound, Search } from "lucide-react";
import { ContactsTable } from "@/components/customers/contacts-table";
import { Panel } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { Page } from "@/lib/crm";
import { contactParams, contactQuery, contactSorts, contactStates, readContactFilters, type ContactFilters, type ContactRow } from "@/lib/customer-list";
import { prefsCookie, readPage, readPer, readPrefs } from "@/lib/list-view";

export const generateMetadata = translatedTitle("Customer contacts");
const base = "/admin/customers/contacts";

/** The people of every customer in one list. */
export default async function ContactsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  await requirePermission("customers.manage");
  const params = await searchParams;
  const prefs = readPrefs((await cookies()).get(prefsCookie("contact"))?.value, contactSorts);
  const asked = readContactFilters(params);
  const filters: ContactFilters = asked.sort ? asked : { ...asked, sort: prefs.sort ?? "name", dir: prefs.sort ? prefs.dir : "asc" };
  const per = readPer(params, prefs);
  const query = contactQuery(filters);
  query.set("page", String(readPage(params)));
  query.set("per_page", String(per));
  const records = await crmApi<Page<ContactRow>>(`/contacts?${query}`);
  const at = (next: Partial<ContactFilters>) => { const search = contactParams(next); return search.size ? `${base}?${search}` : base; };
  return <div className="contracts-page">
    <Link className="back-link no-print" href="/admin/customers"><ArrowLeft size={16} /> {t("Back to customers")}</Link>
    <div className="page-heading"><div><h1>{t("Customer contacts")}</h1><p>{t("Everyone who can be called, emailed or given access to the customer portal.")}</p></div></div>
    <nav className="segmented no-print" aria-label={t("Show")}>
      <Link href={at({ ...asked, state: "" })} aria-current={asked.state === "" ? "page" : undefined}>{t("All")}</Link>
      {Object.entries(contactStates).map(([state, label]) => <Link key={state} href={at({ ...asked, state })} aria-current={asked.state === state ? "page" : undefined}>{t(label)}</Link>)}
    </nav>
    <Panel className="contract-list">
      <ContactsTable rows={records.data} meta={records.meta} per={per} filters={filters} prefs={prefs}
        search={<form action={base} className="search-inline" role="search">
          {[...contactParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search contacts")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search name, email, phone or customer…")} /></label>
        </form>}
        empty={<div className="empty-state"><ContactRound size={28} aria-hidden="true" /><h3>{t("Nobody here")}</h3><p>{asked.q || asked.state || asked.customer ? <Link href={base}>{t("Show all of them")}</Link> : t("Contacts are added on a customer's page.")}</p></div>} />
    </Panel>
  </div>;
}
