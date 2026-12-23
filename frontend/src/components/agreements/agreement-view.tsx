import Link from "next/link";
import { Download, ExternalLink, FileSignature, Paperclip } from "lucide-react";
import { getAppearance } from "@/lib/appearance-server";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { agreementKinds, fileLabels, type Agreement } from "@/lib/agreements";
import { AgreementStatusPill } from "./status-pill";
import { PricedLines } from "@/components/sales/priced-lines";
import type { Page } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";
import { intlLocale, type T } from "@/lib/i18n";
import { useT } from "#use-t";
import { formatDate } from "@/lib/crm";

export function AgreementList({ records, base, pageHref, staff = false }: { records: Page<Agreement>; base: string; pageHref?: (page: number) => string; staff?: boolean; }) {
  const t = useT();
  const href = pageHref ?? ((page: number) => `${base}?page=${page}`);
  return <Panel>
    {records.data.length ? <DataTable label={t("Contracts and proposals")} className="rows-on-phone"><thead><tr><th>{t("Title")}</th><th>{t("Status")}</th><th>{t("Dates")}</th><th className="numeric">{t("Value")}</th></tr></thead>
      <tbody>{records.data.map((item) => <tr key={item.id}>
        <th scope="row"><Link href={`${base}/${item.id}`}>{item.title}</Link>
          <div><small>{t(agreementKinds[item.kind])} {item.number}{staff && (item.customer ?? item.lead) && ` · ${(item.customer ?? item.lead)!.name}`}{staff && item.lead && !item.customer && ` ${t("(lead)")}`}</small></div></th>
        <td><AgreementStatusPill agreement={item} /></td>
        <td data-label={t("Dates")}>{datesLine(item, t) ?? <span className="muted">—</span>}</td>
        <td className="numeric" data-label={t("Value")}>{item.value_cents ? usd(item.value_cents) : <span className="muted">—</span>}</td>
      </tr>)}</tbody></DataTable>
      : <div className="empty-state"><FileSignature size={28} aria-hidden="true" /><h3>{t("Nothing here yet")}</h3><p>{staff ? t("Write a contract or a proposal to send for signature.") : t("Contracts and proposals we send you will appear here.")}</p></div>}
    {records.meta.last_page > 1 && <nav className="table-footer" aria-label={t("Pages")}>
      {records.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href(records.meta.current_page - 1)}>{t("Previous")}</Link>}
      <span>{t("Page {page} of {pages}", { page: records.meta.current_page, pages: records.meta.last_page })}</span>
      {records.meta.current_page < records.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href(records.meta.current_page + 1)}>{t("Next")}</Link>}
    </nav>}
  </Panel>;
}

function datesLine(item: Agreement, t: T) {
  const day = (value: string) => formatDay(value, undefined, t.locale);
  if (item.kind === "contract" && (item.starts_on || item.ends_on)) return `${item.starts_on ? day(item.starts_on) : "…"} – ${item.ends_on ? day(item.ends_on) : "…"}`;
  if (item.kind === "proposal" && item.valid_until) return t("Open until {date}", { date: day(item.valid_until) });
  return null;
}

/**
 * Who signed, when, and (for staff) from which IP, with the signature. Shown first, so it is the
 * first thing seen on a phone and prints with the agreement.
 */
function SigningRecord({ agreement, t }: { agreement: Agreement; t: T }) {
  const when = agreement.accepted_at ? new Intl.DateTimeFormat(intlLocale(t.locale), { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" }).format(new Date(agreement.accepted_at)) : null;
  return <Panel className="agreement-signed">
    <div className="agreement-signed-facts">
      <h2>{agreement.marked_signed_at ? when ? t("Marked as signed on {date}", { date: when }) : t("Marked as signed") : when ? t("Signed on {date}", { date: when }) : t("Signed")}</h2>
      {agreement.marked_signed_by && <p>{t("Marked by {name}. There is no drawn signature.", { name: agreement.marked_signed_by })}</p>}
      {agreement.signer_name && <p>{t("Signed by")} <strong>{agreement.signer_name}</strong>{agreement.signer_email && <> ({agreement.signer_email})</>}</p>}
      {agreement.signer_ip && <p>{t("From IP address")} <strong>{agreement.signer_ip}</strong></p>}
    </div>
    {/* eslint-disable-next-line @next/next/no-img-element -- a stored data: URL, not an optimisable asset */}
    {agreement.signature && <img className="signature-image" src={agreement.signature} alt={agreement.signer_name ? t("Signature of {name}", { name: agreement.signer_name }) : t("Signature of the signer")} />}
    {/* eslint-disable-next-line @next/next/no-img-element -- a stored data: URL, not an optimisable asset */}
    {agreement.initials_image && <img className="signature-image initials-image" src={agreement.initials_image} alt={agreement.signer_name ? t("Initials of {name}", { name: agreement.signer_name }) : t("Initials of the signer")} />}
  </Panel>;
}

/** The contract logo (or the main logo) above the text, on screen and in print. */
export async function AgreementLogo() {
  const { contract_logo_image, logo_image, brand_name } = await getAppearance();
  const logo = contract_logo_image ?? logo_image;
  if (!logo) return null;
  // eslint-disable-next-line @next/next/no-img-element -- small uploaded logo served from this site
  return <div className="agreement-logo"><img src={logo} alt={brand_name} /></div>;
}

/** The attachments that go with the text, such as an exhibit or a warranty. `base` is where this reader downloads them from. */
export function AgreementExhibits({ agreement, base }: { agreement: Agreement; base: string }) {
  const t = useT();
  if (!agreement.exhibits?.length) return null;
  return <Panel className="vendor-files agreement-exhibits"><h2><Paperclip size={17} aria-hidden="true" /> {t("Attachments")}</h2>
    <ul className="vendor-file-list">{agreement.exhibits.map((file) => <li key={file.id}><span className="pill">{t(fileLabels[file.label])}</span>
      {file.link_url ? <a className="vendor-file-name" href={file.link_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden="true" />{file.name}</a>
        : <a className="vendor-file-name" href={`${base}/${file.id}`}><Download size={15} aria-hidden="true" />{file.name}</a>}</li>)}</ul></Panel>;
}

/** The signer's initials are filled in when they sign. Until then the reader sees a blank to initial, not the field's code name. */
const withInitialBlanks = (content: string | null | undefined) => (content ?? "").replace(/\{(?:customer_initials|contacts?_initials|initials|c_initials?)\}/gi, "______");

export function AgreementBody({ agreement }: { agreement: Agreement }) {
  const t = useT();
  const day = (value: string | null) => formatDay(value, undefined, t.locale);
  const content = withInitialBlanks(agreement.content);
  const facts: [string, string][] = [];
  if (agreement.value_cents) facts.push([agreement.kind === "contract" ? t("Contract value") : t("Total"), usd(agreement.value_cents)]);
  const dates = datesLine(agreement, t);
  if (agreement.proposal_date) facts.push([t("Date"), day(agreement.proposal_date)]);
  if (dates) facts.push([agreement.kind === "contract" ? t("Term") : t("Valid"), dates]);
  return <>
    {agreement.status === "accepted" && <SigningRecord agreement={agreement} t={t} />}
    <AgreementLogo />
    {facts.length > 0 && <dl className="sales-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {!content.trim() ? null : agreement.content_format === "html"
      // Cleaned by the API with an allow-list (SafeHtml::document) before it was stored.
      ? <Panel className="agreement-text agreement-html"><div dangerouslySetInnerHTML={{ __html: content }} /></Panel>
      : <Panel className="agreement-text">
        {content.split(/\n{2,}/).map((block, index) => <p key={index}>{block.split("\n").map((line, at) => <span key={at}>{at > 0 && <br />}{line}</span>)}</p>)}
      </Panel>}
    {agreement.items_below && agreement.items && <Panel className="sales-sheet"><PricedLines items={agreement.items} totals={{ subtotal_cents: agreement.subtotal_cents ?? 0, discount_cents: agreement.discount_cents ?? 0, adjustment_cents: agreement.adjustment_cents, total_cents: agreement.value_cents, taxes: agreement.taxes ?? [] }} /></Panel>}
    {agreement.status === "declined" && <p className="notice info">{agreement.declined_at ? t("Declined on {date}.", { date: formatDate(agreement.declined_at, t.locale) }) : t("Declined.")}</p>}
    {agreement.status === "void" && <p className="notice info">{agreement.kind === "contract" ? t("This contract was withdrawn.") : t("This proposal was withdrawn.")}</p>}
    {agreement.expired && <p className="notice info">{t("This proposal expired on {date}. Ask us for an updated one.", { date: day(agreement.valid_until) })}</p>}
  </>;
}
