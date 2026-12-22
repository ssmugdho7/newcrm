"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GripVertical } from "lucide-react";
import { updateLeadStatus } from "@/lib/actions";
import { formatDate, initials, type Lead, type LeadStatus } from "@/lib/crm";
import { sourceName, statusName, statusPill, type LeadCatalog } from "@/lib/leads";
import { useT } from "@/components/i18n-provider";

export type BoardColumn = { status: LeadStatus; leads: Lead[]; total: number };

/**
 * Leads grouped by status. Drag a card to another column, or use its "Move to" menu
 * (keyboard and touch friendly). Both call the same server action as the list view,
 * so permissions and validation stay in the API.
 */
export function LeadBoard({ columns: initial, query, catalog }: { columns: BoardColumn[]; query: string; catalog: LeadCatalog }) {
  const t = useT();
  const router = useRouter();
  const [columns, setColumns] = useState(initial);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<LeadStatus | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "status"; text: string } | null>(null);
  const [, startTransition] = useTransition();

  function move(id: number, to: LeadStatus) {
    const from = columns.find((column) => column.leads.some((lead) => lead.id === id));
    const lead = from?.leads.find((item) => item.id === id);
    if (!from || !lead || from.status === to) return;
    const previous = columns;
    setColumns(columns.map((column) => column.status === from.status
      ? { ...column, leads: column.leads.filter((item) => item.id !== id), total: column.total - 1 }
      : column.status === to ? { ...column, leads: [{ ...lead, status: to }, ...column.leads], total: column.total + 1 } : column));
    startTransition(async () => {
      const data = new FormData();
      data.set("status", to);
      const result = await updateLeadStatus(id, {}, data);
      if (result.message) {
        setColumns(previous);
        setMessage({ tone: "error", text: `${lead.name}: ${t(result.message)}` });
      } else {
        setMessage({ tone: "status", text: t("{name} moved to {status}.", { name: lead.name, status: t(statusName(catalog, to)) }) });
        router.refresh();
      }
    });
  }

  return <>
    {message && <p className={message.tone === "error" ? "notice error" : "visually-hidden"} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
    <div className="lead-board" aria-label={t("Leads by status")}>
      {columns.map((column) => <section key={column.status} className={`board-column${over === column.status ? " is-over" : ""}`} aria-label={t("{status}, {total} leads", { status: t(statusName(catalog, column.status)), total: column.total })}
        onDragOver={(event) => { if (dragging !== null) { event.preventDefault(); setOver(column.status); } }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null); }}
        onDrop={(event) => { event.preventDefault(); setOver(null); if (dragging !== null) move(dragging, column.status); setDragging(null); }}>
        <header className="board-column-head">
          <span className={statusPill(catalog, column.status)}>{t(statusName(catalog, column.status))}</span>
          <span className="board-count">{column.total}</span>
        </header>
        <div className="board-cards">
          {column.leads.map((lead) => <article key={lead.id} className={`board-card${dragging === lead.id ? " is-dragging" : ""}`} draggable
            onDragStart={(event) => { setDragging(lead.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(lead.id)); }}
            onDragEnd={() => { setDragging(null); setOver(null); }}>
            <div className="board-card-top">
              <span className={`avatar lead-avatar tone-${lead.id % 5}`} aria-hidden="true">{initials(lead.name)}</span>
              <div><Link className="lead-link" href={`/admin/leads/${lead.id}`}><strong>{lead.name}</strong></Link>{(lead.email || lead.phone) && <small>{lead.email || lead.phone}</small>}</div>
              <GripVertical size={16} className="board-grip" aria-hidden="true" />
            </div>
            <p className="board-meta">{lead.company ? `${lead.company} · ` : ""}{t(sourceName(catalog, lead.source))} · {formatDate(lead.created_at, t.locale)}</p>
            <p className="board-meta">{lead.assignees.map((member) => member.name).join(", ") || t("Unassigned")}</p>
            <label className="board-move"><span>{t("Move to")}</span>
              <select value={lead.status} onChange={(event) => move(lead.id, event.target.value as LeadStatus)} aria-label={t("Move {name} to another status", { name: lead.name })}>
                {catalog.statuses.map((option) => <option key={option.key} value={option.key}>{option.name}</option>)}
              </select>
            </label>
          </article>)}
          {column.leads.length === 0 && <p className="board-empty">{t("Drop a lead here")}</p>}
          {column.total > column.leads.length && <Link className="board-more" href={`/admin/leads?${new URLSearchParams({ ...(query ? { q: query } : {}), status: column.status })}`}>
            {t("View all {total} in the list", { total: column.total })}</Link>}
        </div>
      </section>)}
    </div>
  </>;
}
