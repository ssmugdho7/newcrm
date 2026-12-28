"use client";

import Link from "@/platform/link";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ListChecks, Pin } from "lucide-react";
import { ProgressBar, ProjectStatusPill } from "./status-pill";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { ListTable, type ListColumn } from "@/components/list-table";
import { Menu } from "@/components/menu";
import { initials } from "@/lib/crm";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { deleteProjects, moveProjects } from "@/lib/project-actions";
import { billingTypes, projectParams, projectQuery, type ProjectFields, type ProjectFilters, type ProjectRow, type ProjectStatusOption } from "@/lib/project-list";
import { formatDay, usd } from "@/lib/sales";

type Props = {
  rows: ProjectRow[]; fields: ProjectFields; statuses: ProjectStatusOption[]; meta: ListMeta; per: number; filters: ProjectFilters; prefs: ListPrefs;
  today: string; money: boolean; manage: boolean; /** Can open the customer's own page. */ customers: boolean; search: ReactNode; empty: ReactNode;
};
const base = "/admin/projects";
const dash = <span className="muted">—</span>;

/** The legacy columns, in the legacy order. */
export function ProjectsTable({ rows, fields, statuses, meta, per, filters, prefs, today, money, manage, customers, search, empty }: Props) {
  const t = useT();
  const [asking, setAsking] = useState<{ rows: ProjectRow[]; clear?: () => void } | null>(null);
  const [notice, setNotice] = useState("");
  const date = (value: string | null) => value ? <span className="nowrap">{formatDay(value, undefined, t.locale)}</span> : dash;
  const late = (row: ProjectRow) => row.deadline_on !== null && row.deadline_on < today && row.status !== "completed" && row.status !== "cancelled";
  const columns: ListColumn<ProjectRow>[] = [
    { id: "customer", label: t("Customer"), sort: "customer", cell: (row) => <Link href={customers ? `/admin/customers/${row.customer_account.id}` : `${base}?customer=${row.customer_account.id}`}>{row.customer_account.name}</Link> },
    { id: "tags", label: t("Tags"), cell: (row) => row.tag_names.length ? <span className="pill-row">{row.tag_names.map((tag) => <Link key={tag} className="pill" href={`${base}?tag=${encodeURIComponent(tag)}`}>{tag}</Link>)}</span> : dash },
    { id: "starts_on", label: t("Start date"), sort: "starts_on", cell: (row) => date(row.starts_on) },
    { id: "deadline_on", label: t("Deadline"), sort: "deadline_on", cell: (row) => late(row) ? <span className="late-date">{date(row.deadline_on)}<span className="pill pill-lost">{t("Late")}</span></span> : date(row.deadline_on) },
    { id: "members", label: t("Members"), cell: (row) => row.members.length ? <span className="avatar-stack" title={row.members.map(({ name }) => name).join(", ")}>{row.members.slice(0, 5).map((person) => <span key={person.id} className={`avatar tone-${person.id % 5}`} aria-hidden="true">{initials(person.name)}</span>)}{row.members.length > 5 && <span className="avatar" aria-hidden="true">+{row.members.length - 5}</span>}<span className="visually-hidden">{row.members.map(({ name }) => name).join(", ")}</span></span> : dash },
    { id: "status", label: t("Status"), sort: "status", cell: (row) => <ProjectStatusPill status={row.project_status} phase={row.status} /> },
    { id: "progress", label: t("Progress"), cell: (row) => <ProgressBar percent={row.percent} label={t("Progress of {name}", { name: row.name })} /> },
    ...(money ? [{ id: "cost", label: t("Contract value"), sort: "cost", numeric: true, extra: true, cell: (row: ProjectRow) => row.cost_cents != null ? usd(row.cost_cents) : dash }] : []),
    { id: "billing", label: t("Billing type"), extra: true, cell: (row) => t(billingTypes[row.billing_type]) },
    { id: "hours", label: t("Estimated hours"), numeric: true, extra: true, cell: (row) => row.estimated_hours ?? dash },
    { id: "tasks", label: t("Tasks"), numeric: true, extra: true, cell: (row) => `${row.done_tasks_count} / ${row.tasks_count}` },
    // The company's own fields can be added to the legacy columns.
    ...fields.map((field): ListColumn<ProjectRow> => ({ id: `field_${field.id}`, label: field.name, extra: true, cell: (row) => { const value = row.field_values?.[field.id]; return value ? field.type === "date" ? formatDay(value, undefined, t.locale) : value.replaceAll("\n", ", ").slice(0, 160) : dash; } })),
  ];
  const move = async (chosen: ProjectRow[], status: number, clear: () => void) => {
    const result = await moveProjects(chosen.map(({ id }) => id), status);
    setNotice(result.message ?? "");
    if (result.saved) clear();
  };
  const params = projectParams(filters).toString();
  return <>
    {notice && <p className="notice error" role="alert">{t(notice)}</p>}
    <ListTable list="project" label={t("Projects")} base={base} params={params} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", sort: "number", cell: (row) => row.id }}
      name={{ label: t("Project name"), sort: "name", cell: (row) => <>{row.pinned && <Pin size={13} className="pin-mark" aria-label={t("Pinned")} />}<Link href={`${base}/${row.id}`}>{row.name}</Link>
        <span className="row-links no-print"><Link href={`${base}/${row.id}`}>{t("View")}<span className="visually-hidden"> {row.name}</span></Link>
          {manage && <><Link href={`${base}/${row.id}/copy`}>{t("Copy")}<span className="visually-hidden"> {row.name}</span></Link><Link href={`${base}/${row.id}/edit`}>{t("Edit")}<span className="visually-hidden"> {row.name}</span></Link>
            <button type="button" className="danger-text" onClick={() => setAsking({ rows: [row] })}>{t("Delete")}<span className="visually-hidden"> {row.name}</span></button></>}</span></> }}
      rowClass={(row) => row.status === "cancelled" ? "row-off" : undefined} rowTitle={(row) => row.name}
      bulk={manage ? (chosen, clear) => <Menu label={t("Change selected")} icon={<ListChecks size={15} aria-hidden="true" />} size="compact" align="start">
        <div className="menu-scroll" role="group" aria-label={t("Move to status")}><p className="menu-title">{t("Move to status")}</p>{statuses.map((status) => <button key={status.id} type="button" className="menu-item" onClick={() => void move(chosen, status.id, clear)}><span className="status-dot" style={{ background: status.color }} aria-hidden="true" />{t(status.name)}</button>)}</div>
        <a className="menu-item" href={`/project-export?${projectQuery(filters)}&ids=${chosen.map(({ id }) => id).join(",")}`} download>{t("Export selected (CSV)")}</a>
        <button type="button" className="menu-item danger-text" onClick={() => setAsking({ rows: chosen, clear })}>{t("Delete selected")}</button></Menu> : undefined}
      exportHref={`/project-export?${projectQuery(filters)}`} search={search} empty={empty} />
    {asking && createPortal(<DeletePrompt title={asking.rows.length === 1 ? t("Move “{title}” to Trash?", { title: asking.rows[0].name }) : t("Move the {count} selected to Trash?", { count: asking.rows.length })}
      description={t("The project, tasks and milestones will disappear from the active workspace. Restore the project to make its active items available again.")}
      action={async (state, data) => { const result = await deleteProjects(asking.rows.map(({ id }) => id), state, data); if (result.saved) asking.clear?.(); return result; }} onClose={() => setAsking(null)} />, document.body)}
  </>;
}
