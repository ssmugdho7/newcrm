import { NotebookPen, Paperclip } from "lucide-react";
import { initials, type Lead } from "@/lib/crm";
import { sourceName, usdWhole, type LeadCatalog } from "@/lib/leads";
import type { BoardCard } from "@/components/status-board";
import { timeAgo } from "@/lib/work";
import type { T } from "@/lib/i18n";

/** One lead on the board: its value, where it came from, how long it has been quiet, and who is on it. */
export function leadCard(lead: Lead, catalog: LeadCatalog, now: number, t: T): BoardCard {
  return {
    id: lead.id, name: lead.name, href: `/admin/leads/${lead.id}`, movable: lead.can_update !== false, note: lead.email || lead.phone,
    mark: <span className={`avatar lead-avatar tone-${lead.id % 5}`} aria-hidden="true">{initials(lead.name)}</span>,
    body: <>
      {lead.value_cents ? <p className="board-value">{usdWhole(lead.value_cents)}</p> : null}
      <p className="board-meta">{lead.company ? `${lead.company} · ` : ""}{t("Source: {name}", { name: sourceName(catalog, lead.source) })}</p>
      <p className="board-meta">{lead.last_contacted_at ? t("Last contact: {when}", { when: timeAgo(lead.last_contacted_at, now, t) }) : t("Not contacted yet")} · {t("Created: {when}", { when: timeAgo(lead.created_at, now, t) })}</p>
      <p className="board-meta">{lead.assignees.map(({ name }) => name).join(", ") || t("Unassigned")}</p>
      {Boolean(lead.notes_count || lead.files_count || lead.tags?.length) && <p className="board-marks">
        {lead.notes_count ? <span title={t("Notes")}><NotebookPen size={13} aria-hidden="true" />{lead.notes_count}<span className="visually-hidden"> {t("Notes")}</span></span> : null}
        {lead.files_count ? <span title={t("Files")}><Paperclip size={13} aria-hidden="true" />{lead.files_count}<span className="visually-hidden"> {t("Files")}</span></span> : null}
        {lead.tags?.slice(0, 4).map((tag) => <span key={tag} className="pill">{tag}</span>)}</p>}
    </>,
  };
}
