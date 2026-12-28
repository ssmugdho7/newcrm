import Link from "@/platform/link";
import { BellRing } from "lucide-react";
import { ReminderList } from "@/components/follow-up/reminders-panel";
import { Panel } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { dayKey, type Reminder } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";

export const generateMetadata = translatedTitle("Reminders");

export default async function Reminders({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const done = (await searchParams).view === "done";
  const { data } = await crmApi<{ data: Reminder[] }>(`/reminders?status=${done ? "done" : "open"}`);
  const today = dayKey(new Date(requestTime()));
  const groups = done ? [{ title: t("Done"), items: data }] : [
    { title: t("Due now"), items: data.filter((r) => r.due) },
    { title: t("Later today"), items: data.filter((r) => !r.due && dayKey(r.remind_at) === today) },
    { title: t("Coming up"), items: data.filter((r) => !r.due && dayKey(r.remind_at) > today) },
  ].filter((group) => group.items.length);
  return <>
    <div className="page-heading"><div><h1>{t("Reminders")}</h1><p>{t("Follow-ups you set, or that teammates set for you. Add new ones from a lead, customer, project or task.")}</p></div>
      <nav className="segmented" aria-label={t("Reminder view")}>
        <Link href="/admin/reminders" aria-current={!done ? "page" : undefined}>{t("Open")}</Link>
        <Link href="/admin/reminders?view=done" aria-current={done ? "page" : undefined}>{t("Done")}</Link>
      </nav>
    </div>
    {groups.length ? <div className="reminder-groups">{groups.map((group) => <Panel key={group.title} className="work-panel" aria-label={group.title}>
      <header className="work-heading"><h2>{group.title}</h2><span className="work-count">{group.items.length}</span></header>
      <ReminderList reminders={group.items} showSubject />
    </Panel>)}</div>
      : <Panel className="empty-state"><BellRing size={23} aria-hidden="true" /><h3>{done ? t("Nothing finished yet") : t("You're all caught up")}</h3>
        <p>{done ? t("Reminders you tick off appear here.") : t("Open a lead or project and add a reminder so nothing slips.")}</p></Panel>}
  </>;
}
