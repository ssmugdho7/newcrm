import Link from "next/link";
import { FileSignature } from "lucide-react";
import { getAppearance } from "@/lib/appearance-server";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { agreementKinds, agreementStatuses, agreementTone, type Agreement } from "@/lib/agreements";
import type { Page } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";

export function AgreementStatusPill({ agreement }: { agreement: Agreement }) {
  return agreement.expired
    ? <span className="pill pill-closed">Expired</span>
    : <span className={`pill ${agreementTone[agreement.status]}`}>{agreementStatuses[agreement.status]}</span>;
}

export function AgreementList({ records, base, pageHref, staff = false }: { records: Page<Agreement>; base: string; pageHref?: (page: number) => string; staff?: boolean }) {
  const href = pageHref ?? ((page: number) => `${base}?page=${page}`);
  return <Panel>
    {records.data.length ? <DataTable label="Contracts and proposals"><thead><tr><th>Title</th><th>Status</th><th>Dates</th><th className="numeric">Value</th></tr></thead>
      <tbody>{records.data.map((item) => <tr key={item.id}>
        <th scope="row"><Link href={`${base}/${item.id}`}>{item.title}</Link>
          <div><small>{agreementKinds[item.kind]} {item.number}{staff && (item.customer ?? item.lead) && ` · ${(item.customer ?? item.lead)!.name}`}{staff && item.lead && !item.customer && " (lead)"}</small></div></th>
        <td><AgreementStatusPill agreement={item} /></td>
        <td>{datesLine(item) ?? <span className="muted">—</span>}</td>
        <td className="numeric">{item.value_cents ? usd(item.value_cents) : <span className="muted">—</span>}</td>
      </tr>)}</tbody></DataTable>
      : <div className="empty-state"><FileSignature size={28} aria-hidden="true" /><h3>Nothing here yet</h3><p>{staff ? "Write a contract or a proposal to send for signature." : "Contracts and proposals we send you will appear here."}</p></div>}
    {records.meta.last_page > 1 && <nav className="table-footer" aria-label="Pages">
      {records.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href(records.meta.current_page - 1)}>Previous</Link>}
      <span>Page {records.meta.current_page} of {records.meta.last_page}</span>
      {records.meta.current_page < records.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href(records.meta.current_page + 1)}>Next</Link>}
    </nav>}
  </Panel>;
}

function datesLine(item: Agreement) {
  if (item.kind === "contract" && (item.starts_on || item.ends_on)) return `${item.starts_on ? formatDay(item.starts_on) : "…"} – ${item.ends_on ? formatDay(item.ends_on) : "…"}`;
  if (item.kind === "proposal" && item.valid_until) return `Open until ${formatDay(item.valid_until)}`;
  return null;
}

/** The agreement text as people wrote it: paragraphs and line breaks, never HTML. */
/**
 * Who signed, when, and (for staff) from which IP, with the signature. Shown first, so it is the
 * first thing seen on a phone and prints with the agreement.
 */
function SigningRecord({ agreement }: { agreement: Agreement }) {
  const when = agreement.accepted_at ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" }).format(new Date(agreement.accepted_at)) : null;
  return <Panel className="agreement-signed">
    <div className="agreement-signed-facts">
      <h2>Signed{when && <> on {when}</>}</h2>
      {agreement.signer_name && <p>Signed by <strong>{agreement.signer_name}</strong>{agreement.signer_email && <> ({agreement.signer_email})</>}</p>}
      {agreement.signer_ip && <p>From IP address <strong>{agreement.signer_ip}</strong></p>}
    </div>
    {/* eslint-disable-next-line @next/next/no-img-element -- a stored data: URL, not an optimisable asset */}
    {agreement.signature && <img className="signature-image" src={agreement.signature} alt={`Signature of ${agreement.signer_name ?? "the signer"}`} />}
  </Panel>;
}

/** The contract logo (or the main logo) above the text, on screen and in print. */
async function AgreementLogo() {
  const { contract_logo_image, logo_image, brand_name } = await getAppearance();
  const logo = contract_logo_image ?? logo_image;
  if (!logo) return null;
  // eslint-disable-next-line @next/next/no-img-element -- small uploaded logo served from this site
  return <div className="agreement-logo"><img src={logo} alt={brand_name} /></div>;
}

export function AgreementBody({ agreement }: { agreement: Agreement }) {
  const facts: [string, string][] = [];
  if (agreement.value_cents) facts.push([agreement.kind === "contract" ? "Contract value" : "Total", usd(agreement.value_cents)]);
  const dates = datesLine(agreement);
  if (dates) facts.push([agreement.kind === "contract" ? "Term" : "Valid", dates]);
  return <>
    {agreement.status === "accepted" && <SigningRecord agreement={agreement} />}
    <AgreementLogo />
    {facts.length > 0 && <dl className="sales-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {agreement.content_format === "html"
      // Cleaned by the API with an allow-list (SafeHtml::document) before it was stored.
      ? <Panel className="agreement-text agreement-html"><div dangerouslySetInnerHTML={{ __html: agreement.content ?? "" }} /></Panel>
      : <Panel className="agreement-text">
        {(agreement.content ?? "").split(/\n{2,}/).map((block, index) => <p key={index}>{block.split("\n").map((line, at) => <span key={at}>{at > 0 && <br />}{line}</span>)}</p>)}
      </Panel>}
    {agreement.status === "declined" && <p className="notice info">Declined{agreement.declined_at && <> on {formatDay(agreement.declined_at.slice(0, 10))}</>}.</p>}
    {agreement.status === "void" && <p className="notice info">This {agreement.kind} was withdrawn.</p>}
    {agreement.expired && <p className="notice info">This proposal expired on {formatDay(agreement.valid_until)}. Ask us for an updated one.</p>}
  </>;
}
