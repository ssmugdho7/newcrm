import { MessageSquareText } from "lucide-react";
import { Panel } from "@/components/ui";
import { crmApi, getT } from "@/lib/api";
import { displayPhone, toE164, type PhoneOverview, type TextThread as Thread } from "@/lib/phone";
import { CallButton } from "./call-button";
import { TextThread } from "./text-thread";

/** Texts with a lead or customer, a call button and a send box, on their page. Hidden when the phone is off and nothing was ever texted. */
export async function PhonePanel({ subject, phone }: { subject: { type: "lead" | "customer"; id: number }; phone: string | null | undefined }) {
  const t = await getT();
  const [overview, thread] = await Promise.all([
    crmApi<{ data: PhoneOverview }>("/phone/overview").then((result) => result.data).catch(() => null),
    crmApi<Thread>(`/phone/texts?subject_type=${subject.type}&subject_id=${subject.id}`).catch(() => null),
  ]);
  if (!overview || !thread || (!overview.enabled && thread.data.length === 0)) return null;
  const number = toE164(phone);
  const canUse = overview.enabled && overview.can_use;
  return <Panel className="work-panel phone-panel" aria-labelledby={`texts-${subject.type}`}>
    <header className="work-heading"><MessageSquareText size={17} aria-hidden="true" /><h2 id={`texts-${subject.type}`}>{t("Texts")}</h2>
      {thread.data.length > 0 && <span className="work-count">{thread.data.length}</span>}</header>
    {canUse && number && <CallButton phone={number} display={displayPhone(number)} subject={subject} />}
    {canUse && !number && <p className="field-hint">{t("Add a phone number to this {type} to call or text it.", { type: subject.type })}</p>}
    <TextThread texts={thread.data} phone={number} subject={subject} canSend={canUse && number !== null} optedOut={false} label={t("Texts with this {type}", { type: subject.type })} />
  </Panel>;
}
