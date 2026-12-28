import Link from "@/platform/link";
import { ArrowRight, CalendarDays, ClipboardList, ListTodo, ReceiptText } from "lucide-react";
import { Panel, buttonClass } from "@/components/ui";
import type { Dashboard } from "@/lib/crm";
import { usd } from "@/lib/sales";
import { useT } from "#use-t";
import { intlLocale, type T } from "@/lib/i18n";

const zone = "America/New_York";
const dayLabel = (iso: string, t: T) => new Intl.DateTimeFormat(intlLocale(t.locale), { weekday: "short", month: "short", day: "numeric", timeZone: zone }).format(new Date(iso));
const timeLabel = (iso: string, t: T) => new Intl.DateTimeFormat(intlLocale(t.locale), { hour: "numeric", minute: "2-digit", timeZone: zone }).format(new Date(iso));
const dueLabel = (day: string, t: T) => new Date(`${day}T12:00:00`).toLocaleDateString(intlLocale(t.locale), { month: "short", day: "numeric" });

function Head({ icon: Icon, title, note, href, link }: { icon: typeof ListTodo; title: string; note: string; href: string; link: string }) {
  return <div className="panel-heading widget-head">
    <div><h2><Icon size={18} aria-hidden="true" /> {title}</h2><p>{note}</p></div>
    <Link href={href} className={buttonClass({ size: "compact" })}>{link} <ArrowRight size={15} aria-hidden="true" /></Link>
  </div>;
}

export function TodosWidget({ data }: { data: NonNullable<Dashboard["my_todos"]> }) {
  const t = useT();
  return <Panel className="dash-widget" aria-label={t("My to-dos")}>
    <Head icon={ListTodo} title={t("My to-dos")} note={data.open ? t("{open} open", { open: data.open }) : t("You're all caught up")} href="/admin/todos" link={t("Open list")} />
    {data.items.length ? <ul className="widget-list">{data.items.map((item) => <li key={item.id}>
      <span className="widget-main">{item.body}</span>{item.status === "doing" && <span className="pill pill-in_progress">{t("In progress")}</span>}</li>)}</ul>
      : <p className="widget-empty">{t("Nothing on your list.")} <Link href="/admin/todos">{t("Add something")}</Link>.</p>}
  </Panel>;
}

export function TasksWidget({ data, today }: { data: NonNullable<Dashboard["my_tasks"]>; today: string }) {
  const t = useT();
  return <Panel className="dash-widget" aria-label={t("My open tasks")}>
    <Head icon={ClipboardList} title={t("My open tasks")} note={data.open ? data.overdue ? t("{open} assigned to you, {overdue} overdue", { open: data.open, overdue: data.overdue }) : t("{open} assigned to you", { open: data.open }) : t("No open tasks assigned to you")} href="/admin/tasks" link={t("All tasks")} />
    {data.items.length > 0 && <ul className="widget-list">{data.items.map((task) => <li key={task.id}>
      <span className="widget-main"><Link href={`/admin/tasks/${task.id}`}>{task.name}</Link>{task.project && <small>{task.project.name}</small>}</span>
      {task.due_on && <span className={task.due_on < today ? "pill pill-lost" : "pill"}>{task.due_on < today ? `${t("Overdue")} ` : `${t("Due")} `}{dueLabel(task.due_on, t)}</span>}</li>)}</ul>}
  </Panel>;
}

export function ComingUpWidget({ data }: { data: NonNullable<Dashboard["coming_up"]> }) {
  const t = useT();
  return <Panel className="dash-widget" aria-label={t("Coming up this week")}>
    <Head icon={CalendarDays} title={t("Coming up this week")} note={t("Your visits and calendar events, next 7 days")} href="/admin/calendar" link={t("Calendar")} />
    {data.items.length ? <ul className="widget-list">{data.items.map((item) => <li key={`${item.kind}-${item.id}`}>
      <span className="widget-when">{dayLabel(item.starts_at, t)}<small>{timeLabel(item.starts_at, t)}</small></span>
      <span className="widget-main"><Link href={item.kind === "appointment" ? `/admin/calendar/${item.id}` : `/admin/calendar/events/${item.id}`}>{item.title}</Link>
        <small>{item.kind === "appointment" ? t("Appointment") : t("Event")}</small></span></li>)}</ul>
      : <p className="widget-empty">{t("Nothing on your calendar this week.")}</p>}
  </Panel>;
}

export function InvoicesWidget({ data }: { data: NonNullable<Dashboard["unpaid_invoices"]> }) {
  const t = useT();
  return <Panel className="dash-widget" aria-label={t("Unpaid invoices")}>
    <Head icon={ReceiptText} title={t("Unpaid invoices")} note={data.count ? data.count === 1 ? t("{count} invoice with money owed", { count: data.count }) : t("{count} invoices with money owed", { count: data.count }) : t("Every invoice you sent is paid")} href="/admin/invoices" link={t("Invoices")} />
    <dl className="widget-figures">
      <div><dt>{t("Owed")}</dt><dd>{usd(data.balance_cents)}</dd></div>
      <div className={data.overdue_count ? "is-alert" : undefined}><dt>{t("Overdue")}</dt><dd>{usd(data.overdue_cents)}<small>{data.overdue_count} {data.overdue_count === 1 ? t("invoice") : t("invoices")}</small></dd></div>
    </dl>
  </Panel>;
}
