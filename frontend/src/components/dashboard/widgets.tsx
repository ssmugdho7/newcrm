import Link from "next/link";
import { ArrowRight, CalendarDays, ClipboardList, ListTodo, ReceiptText } from "lucide-react";
import { Panel, buttonClass } from "@/components/ui";
import type { Dashboard } from "@/lib/crm";
import { usd } from "@/lib/sales";

const zone = "America/New_York";
const dayLabel = (iso: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: zone }).format(new Date(iso));
const timeLabel = (iso: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(new Date(iso));
const dueLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function Head({ icon: Icon, title, note, href, link }: { icon: typeof ListTodo; title: string; note: string; href: string; link: string }) {
  return <div className="panel-heading widget-head">
    <div><h2><Icon size={18} aria-hidden="true" /> {title}</h2><p>{note}</p></div>
    <Link href={href} className={buttonClass({ size: "compact" })}>{link} <ArrowRight size={15} aria-hidden="true" /></Link>
  </div>;
}

export function TodosWidget({ data }: { data: NonNullable<Dashboard["my_todos"]> }) {
  return <Panel className="dash-widget" aria-label="My to-dos">
    <Head icon={ListTodo} title="My to-dos" note={data.open ? `${data.open} open` : "You're all caught up"} href="/admin/todos" link="Open list" />
    {data.items.length ? <ul className="widget-list">{data.items.map((item) => <li key={item.id}>
      <span className="widget-main">{item.body}</span>{item.status === "doing" && <span className="pill pill-in_progress">In progress</span>}</li>)}</ul>
      : <p className="widget-empty">Nothing on your list. <Link href="/admin/todos">Add something</Link>.</p>}
  </Panel>;
}

export function TasksWidget({ data, today }: { data: NonNullable<Dashboard["my_tasks"]>; today: string }) {
  return <Panel className="dash-widget" aria-label="My open tasks">
    <Head icon={ClipboardList} title="My open tasks" note={data.open ? `${data.open} assigned to you${data.overdue ? `, ${data.overdue} overdue` : ""}` : "No open tasks assigned to you"} href="/admin/tasks" link="All tasks" />
    {data.items.length > 0 && <ul className="widget-list">{data.items.map((task) => <li key={task.id}>
      <span className="widget-main"><Link href={`/admin/tasks/${task.id}`}>{task.name}</Link>{task.project && <small>{task.project.name}</small>}</span>
      {task.due_on && <span className={task.due_on < today ? "pill pill-lost" : "pill"}>{task.due_on < today ? "Overdue " : "Due "}{dueLabel(task.due_on)}</span>}</li>)}</ul>}
  </Panel>;
}

export function ComingUpWidget({ data }: { data: NonNullable<Dashboard["coming_up"]> }) {
  return <Panel className="dash-widget" aria-label="Coming up this week">
    <Head icon={CalendarDays} title="Coming up this week" note="Your visits and calendar events, next 7 days" href="/admin/calendar" link="Calendar" />
    {data.items.length ? <ul className="widget-list">{data.items.map((item) => <li key={`${item.kind}-${item.id}`}>
      <span className="widget-when">{dayLabel(item.starts_at)}<small>{timeLabel(item.starts_at)}</small></span>
      <span className="widget-main"><Link href={item.kind === "appointment" ? `/admin/calendar/${item.id}` : `/admin/calendar/events/${item.id}`}>{item.title}</Link>
        <small>{item.kind === "appointment" ? "Appointment" : "Event"}</small></span></li>)}</ul>
      : <p className="widget-empty">Nothing on your calendar this week.</p>}
  </Panel>;
}

export function InvoicesWidget({ data }: { data: NonNullable<Dashboard["unpaid_invoices"]> }) {
  return <Panel className="dash-widget" aria-label="Unpaid invoices">
    <Head icon={ReceiptText} title="Unpaid invoices" note={data.count ? `${data.count} ${data.count === 1 ? "invoice" : "invoices"} with money owed` : "Every published invoice is paid"} href="/admin/sales" link="Sales" />
    <dl className="widget-figures">
      <div><dt>Owed</dt><dd>{usd(data.balance_cents)}</dd></div>
      <div className={data.overdue_count ? "is-alert" : undefined}><dt>Overdue</dt><dd>{usd(data.overdue_cents)}<small>{data.overdue_count} {data.overdue_count === 1 ? "invoice" : "invoices"}</small></dd></div>
    </dl>
  </Panel>;
}
