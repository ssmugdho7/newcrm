import Link from "@/platform/link";
import { MessageSquareText, PhoneCall, PhoneIncoming, PhoneOff, PhoneOutgoing, Settings, Voicemail } from "lucide-react";
import { CallButton } from "@/components/phone/call-button";
import { CallResultForm } from "@/components/phone/call-result-form";
import { MyPhoneForm } from "@/components/phone/my-phone-form";
import { TextThread } from "@/components/phone/text-thread";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { callOutcomes, type CallOutcome } from "@/lib/follow-up";
import { clock, phoneParam, type Conversation, type PhoneCall as Call, type PhoneOverview, type TextThread as Thread } from "@/lib/phone";
import { requestTime, timeAgo } from "@/lib/work";

export const generateMetadata = translatedTitle("Phone and texts");

type Search = { view?: string; phone?: string; page?: string; new?: string };
const pageOf = (raw?: string) => typeof raw === "string" && /^\d{1,5}$/.test(raw) ? Math.max(1, Number(raw)) : 1;

export default async function PhonePage({ searchParams }: { searchParams: Promise<Search> }) {
  const t = await getT();
  const user = await requirePermission("phone.use");
  const query = await searchParams;
  const view = query.view === "calls" ? "calls" : "texts";
  const opened = view === "texts" ? phoneParam(query.phone) : null;
  // Opening a conversation marks its texts read (before the unread count is fetched).
  if (opened) await crmApi("/phone/texts/read", { method: "POST", body: { phone: opened } }).catch(() => null);
  early(view === "texts" ? `/phone/conversations?page=${pageOf(query.page)}` : `/phone/calls?page=${pageOf(query.page)}`, view === "texts" && opened && `/phone/texts?phone=${encodeURIComponent(opened)}`);
  const overview = (await crmApi<{ data: PhoneOverview }>("/phone/overview")).data;
  const now = requestTime();
  return <>
    <div className="page-heading"><div><h1>{t("Phone and texts")}</h1>
      <p>{overview.enabled ? <>{t("Calls and texts through the business number")} <strong>{overview.number}</strong>.</> : t("Texts and calls with customers, through the business number.")}</p></div>
      {user.role === "admin" && <div className="heading-actions"><Link className={buttonClass()} href="/admin/phone/settings"><Settings size={16} aria-hidden="true" />{t("Phone settings")}</Link></div>}
    </div>
    {!overview.enabled && <p className="notice info" role="status"><PhoneOff size={16} aria-hidden="true" /> {t("Calling and texting are off until the Twilio account is connected on the server. Old calls and texts still show here.")}</p>}
    <nav className="segmented scroll-x" aria-label={t("Phone")}>
      <Link href="/admin/phone" className={view === "texts" ? "active" : undefined} aria-current={view === "texts" ? "page" : undefined}><MessageSquareText size={15} aria-hidden="true" />{t("Texts")}{overview.unread > 0 && <span className="work-count">{overview.unread}</span>}</Link>
      <Link href="/admin/phone?view=calls" className={view === "calls" ? "active" : undefined} aria-current={view === "calls" ? "page" : undefined}><PhoneCall size={15} aria-hidden="true" />{t("Calls")}</Link>
    </nav>
    {view === "texts" ? await Texts({ query, overview, now }) : await Calls({ query, overview, now })}
    <Panel className="lead-form my-phone"><h2>{t("Your phone")}</h2>{overview.browser_enabled
      ? <p>{t("Open Browser phone at the bottom right, enable it, and allow your microphone. You can make and receive calls from any CRM page while this tab stays open.")}</p>
      : <MyPhoneForm value={overview.call_phone} />}</Panel>
  </>;
}

async function Texts({ query, overview, now }: { query: Search; overview: PhoneOverview; now: number }) {
  const t = await getT();
  const phone = phoneParam(query.phone);
  const composing = query.new === "1" && !phone;
  const list = await crmApi<{ data: Conversation[]; meta: { current_page: number; last_page: number } }>(`/phone/conversations?page=${pageOf(query.page)}`);
  const thread = phone ? await crmApi<Thread>(`/phone/texts?phone=${encodeURIComponent(phone)}`) : null;
  const subject = thread?.meta.subject ? { type: thread.meta.subject.type, id: thread.meta.subject.id } : null;
  return <div className={`phone-inbox ${phone || composing ? "has-thread" : ""}`}>
    <Panel className="phone-conversations">
      <div className="panel-heading"><h2>{t("Conversations")}</h2>{overview.enabled && <Link className={buttonClass({ size: "compact", variant: "primary" })} href="/admin/phone?new=1">{t("New text")}</Link>}</div>
      {list.data.length ? <ul className="conversation-list">{list.data.map((row) => <li key={row.phone}>
        <Link href={`/admin/phone?phone=${encodeURIComponent(row.phone)}`} className={row.phone === phone ? "active" : undefined} aria-current={row.phone === phone ? "true" : undefined}>
          <span className="conversation-top"><strong>{row.subject?.name || row.display}</strong>{row.unread > 0 && <span className="work-count" aria-label={t("{unread} unread", { unread: row.unread })}>{row.unread}</span>}
            <time dateTime={row.last.created_at ?? undefined}>{row.last.created_at ? timeAgo(row.last.created_at, now, t) : ""}</time></span>
          <small>{row.subject ? `${row.display} · ` : ""}{row.last.direction === "outbound" ? `${t("You:")} ` : ""}{row.last.body}</small>
        </Link></li>)}</ul> : <p className="work-empty">{t("No texts yet. Texts customers send to the business number appear here.")}</p>}
      {list.meta.last_page > 1 && <nav className="table-footer" data-pages={list.meta.last_page} aria-label={t("Conversation pages")}>
        {list.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={`/admin/phone?page=${list.meta.current_page - 1}`}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: list.meta.current_page, last_page: list.meta.last_page })}</span>
        {list.meta.current_page < list.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={`/admin/phone?page=${list.meta.current_page + 1}`}>{t("Next")}</Link>}
      </nav>}
    </Panel>
    {(thread || composing) && <Panel className="phone-thread">
      <div className="panel-heading"><div><Link href="/admin/phone" className="back-link phone-back">{t("All conversations")}</Link>
        <h2>{composing ? t("New text") : thread?.meta.subject?.name || thread?.meta.display}</h2>
        {thread?.meta.subject && <p className="muted"><Link href={thread.meta.subject.url}>{thread.meta.subject.type === "lead" ? t("Lead") : t("Customer")}</Link> · {thread.meta.display}</p>}</div>
        {thread && overview.enabled && phone && <CallButton phone={phone} display="back" subject={subject} />}</div>
      <TextThread texts={thread?.data ?? []} phone={phone} subject={subject} canSend={composing ? overview.enabled : Boolean(thread?.meta.can_send)}
        optedOut={Boolean(thread?.meta.opted_out)} label={t("Texts with {display}", { display: t(thread?.meta.display ?? "a new number") })} />
    </Panel>}
  </div>;
}

async function Calls({ query, overview, now }: { query: Search; overview: PhoneOverview; now: number }) {
  const t = await getT();
  const list = await crmApi<{ data: Call[]; meta: { current_page: number; last_page: number; total: number } }>(`/phone/calls?page=${pageOf(query.page)}`);
  return <Panel className="phone-calls">
    <div className="panel-heading"><h2>{t("Calls")}</h2><small className="muted">{list.meta.total === 1 ? t("{total} call through the business number", { total: list.meta.total }) : t("{total} calls through the business number", { total: list.meta.total })}</small></div>
    {list.data.length ? <ol className="call-list phone-call-list">{list.data.map((call) => {
      const Icon = call.outcome === "voicemail" ? Voicemail : call.direction === "outbound" ? PhoneOutgoing : PhoneIncoming;
      return <li key={call.id}>
        <span className={`call-icon outcome-${call.outcome}`} aria-hidden="true"><Icon size={15} /></span>
        <div>
          <p className="call-meta"><strong>{call.subject ? <Link href={call.subject.url}>{call.subject.name}</Link> : call.display ?? t("Unknown number")}</strong>
            <span>{call.direction === "outbound" ? t("Outgoing") : t("Incoming")} · {t(callOutcomes[call.outcome as CallOutcome] ?? call.outcome)}</span>
            {call.duration_seconds ? <span>{clock(call.duration_seconds)}</span> : null}
            <time dateTime={call.called_at}>{timeAgo(call.called_at, now, t)}</time></p>
          <small>{call.subject && call.display ? `${call.display} · ` : ""}{call.by?.name ?? (call.direction === "inbound" ? t("Business number") : t("Former staff"))}{call.disposition && <> · <strong>{call.disposition}</strong></>}</small>
          {call.has_recording && <audio className="call-recording" controls preload="none" src={`/phone-recording/${call.id}`} aria-label={`${call.outcome === "voicemail" ? t("Voicemail") : t("Recording")}${call.recording_seconds ? `, ${clock(call.recording_seconds)}` : ""}`} />}
          {call.notes && <p className="call-notes">{call.notes}</p>}
          <details className="call-result"><summary>{call.disposition || call.notes ? t("Change result") : t("Add result")}</summary>
            <CallResultForm callId={call.id} disposition={call.disposition} notes={call.notes} dispositions={overview.dispositions} /></details>
          {overview.enabled && call.phone && <CallButton phone={call.phone} display="back" subject={call.subject ? { type: call.subject.type, id: call.subject.id } : null} />}
        </div>
      </li>;
    })}</ol> : <p className="work-empty">{t("No calls yet. Calls to and from the business number appear here, with voicemails.")}</p>}
    {list.meta.last_page > 1 && <nav className="table-footer" data-rows={list.meta.total} data-pages={list.meta.last_page} aria-label={t("Call pages")}>
      {list.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={`/admin/phone?view=calls&page=${list.meta.current_page - 1}`}>{t("Previous")}</Link>}
      <span>{t("Page {current_page} of {last_page}", { current_page: list.meta.current_page, last_page: list.meta.last_page })}</span>
      {list.meta.current_page < list.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={`/admin/phone?view=calls&page=${list.meta.current_page + 1}`}>{t("Next")}</Link>}
    </nav>}
  </Panel>;
}
