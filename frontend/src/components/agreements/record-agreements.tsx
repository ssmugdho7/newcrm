import Link from "next/link";
import { FilePenLine, FileSignature, FileText, Plus } from "lucide-react";
import { AgreementStatusPill } from "./status-pill";
import { StatusPills } from "@/components/sales/sales-view";
import { buttonClass, Panel } from "@/components/ui";
import { agreementBase, type Agreement, type AgreementKind } from "@/lib/agreements";
import { crmApi, getT } from "@/lib/api";
import { can, type Page, type User } from "@/lib/crm";
import { formatDay, usd, type SalesDocument } from "@/lib/sales";

const shown = 10;

/** The contracts or proposals of one customer, lead or project, with a button to write the next one. */
export async function RecordAgreements({ kind, of, id, customer, viewer }: { kind: AgreementKind; of: "customer" | "lead" | "project"; id: number; customer?: number; viewer: User }) {
  if (!can(viewer, "sales.view")) return null;
  const t = await getT();
  const contract = kind === "contract";
  const { data, meta } = await crmApi<Page<Agreement>>(`/agreements?${new URLSearchParams({ kind, [of]: String(id), per_page: String(shown) })}`);
  const editable = can(viewer, "sales.manage");
  if (!data.length && !editable) return null;
  const create = new URLSearchParams({ [of]: String(id), ...(customer ? { customer: String(customer) } : {}) });
  const Icon = contract ? FileSignature : FilePenLine;
  return <Panel className="work-panel no-print"><header className="work-heading"><Icon size={17} aria-hidden="true" /><h2>{contract ? t("Contracts") : t("Proposals")}</h2>{meta.total > 0 && <span className="work-count">{meta.total}</span>}
    {editable && <Link href={`${agreementBase[kind]}/new?${create}`} className={buttonClass({ variant: "primary", size: "compact", className: "heading-action" })}><Plus size={15} aria-hidden="true" />{contract ? t("New contract") : t("New proposal")}</Link>}</header>
    {data.length ? <ul className="record-papers">{data.map((item) => <li key={item.id}><span><Link href={`${agreementBase[kind]}/${item.id}`}>{item.title}</Link><small className="muted">{[item.number, item.type?.name, item.ends_on && t("Ends {date}", { date: formatDay(item.ends_on, undefined, t.locale) }), item.valid_until && t("Open until {date}", { date: formatDay(item.valid_until, undefined, t.locale) })].filter(Boolean).join(" · ")}</small></span>
      <AgreementStatusPill agreement={item} /><strong>{usd(item.value_cents)}</strong></li>)}</ul> : <p className="work-empty">{contract ? t("No contracts yet.") : t("No proposals yet.")}</p>}
    {meta.total > shown && <Link href={`${agreementBase[kind]}?${of}=${id}`}>{t("Show all {count}", { count: meta.total })}</Link>}
  </Panel>;
}

/** A customer's estimates and invoices, latest first. */
export async function RecordDocuments({ customer, name, viewer }: { customer: number; name: string; viewer: User }) {
  if (!can(viewer, "sales.view")) return null;
  const t = await getT();
  const { data, meta } = await crmApi<Page<SalesDocument>>(`/sales/documents?customer=${customer}`);
  const editable = can(viewer, "sales.manage");
  if (!data.length && !editable) return null;
  return <Panel className="work-panel no-print"><header className="work-heading"><FileText size={17} aria-hidden="true" /><h2>{t("Estimates and invoices")}</h2>{meta.total > 0 && <span className="work-count">{meta.total}</span>}
    {editable && <Link href={`/admin/sales/new?customer=${customer}`} className={buttonClass({ variant: "primary", size: "compact", className: "heading-action" })}><Plus size={15} aria-hidden="true" />{t("New estimate or invoice")}</Link>}</header>
    {data.length ? <ul className="record-papers">{data.slice(0, shown).map((item) => <li key={item.id}><span><Link href={`/admin/sales/${item.id}`}>{item.title}</Link><small className="muted">{[item.number, item.issue_date && formatDay(item.issue_date, undefined, t.locale)].filter(Boolean).join(" · ")}</small></span>
      <StatusPills document={item} /><strong>{usd(item.total_cents)}</strong></li>)}</ul> : <p className="work-empty">{t("No estimates or invoices yet.")}</p>}
    {meta.total > shown && <Link href={`/admin/sales?${new URLSearchParams({ q: name })}`}>{t("Show all {count}", { count: meta.total })}</Link>}
  </Panel>;
}
