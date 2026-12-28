"use client";

import Link from "@/platform/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Lock, Paperclip, Pin, Trash2 } from "lucide-react";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { ListTable, type ListColumn } from "@/components/list-table";
import { Menu } from "@/components/menu";
import { Button, buttonClass } from "@/components/ui";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { deleteNotes } from "@/lib/note-actions";
import { noteParams, noteQuery, type NoteFilters, type NoteRow } from "@/lib/notes";
import { businessZone } from "@/lib/follow-up";
import { LabelPill, PriorityPill, ShareNote, Swatch } from "./note-parts";

type Props = { rows: NoteRow[]; meta: ListMeta; per: number; filters: NoteFilters; prefs: ListPrefs; search: ReactNode; empty: ReactNode };
const base = "/admin/notes";
const dash = <span className="muted">—</span>;
const formats = [["csv", "CSV"], ["xlsx", "Excel"], ["pdf", "PDF"]] as const;

/** The legacy columns, in the legacy order. */
export function NotesTable({ rows, meta, per, filters, prefs, search, empty }: Props) {
  const t = useT();
  const [asking, setAsking] = useState<{ what: "delete" | "share" | "read"; rows: NoteRow[]; clear?: () => void } | null>(null);
  const one = asking?.rows[0];
  const when = new Intl.DateTimeFormat(t.locale === "es" ? "es-US" : "en-US", { timeZone: businessZone, dateStyle: "medium", timeStyle: "short" });
  const columns: ListColumn<NoteRow>[] = [
    { id: "source", label: t("Source"), sort: "source", cell: (row) => <LabelPill label={row.source} /> },
    { id: "related", label: t("Related record"), cell: (row) => row.related ? row.related.url ? <Link href={row.related.url}>{row.related.name}</Link> : row.related.name : dash },
    { id: "note", label: t("Note"), sort: "note", cell: (row) => <button type="button" className="text-button note-snippet" title={t("Read the whole note")} onClick={() => setAsking({ what: "read", rows: [row] })}>{row.body.length > 75 ? `${row.body.slice(0, 75).trimEnd()}…` : row.body}</button> },
    { id: "priority", label: t("Priority"), sort: "priority", cell: (row) => <PriorityPill value={row.priority} /> },
    { id: "color", label: t("Color"), sort: "color", cell: (row) => <Swatch color={row.color} /> },
    { id: "created", label: t("Created"), sort: "date", cell: (row) => <span className="nowrap">{when.format(new Date(row.created_at))}</span> },
    { id: "files", label: t("Attachment"), cell: (row) => row.files.length ? <span className="receipt-links">{row.files.slice(0, 2).map((file) => <a key={file.id} href={`/record-file/note/${row.id}/${file.id}`} title={file.name}><Paperclip size={13} aria-hidden="true" /><span>{file.name}</span></a>)}{row.files.length > 2 && <small className="muted">+{row.files.length - 2}</small>}</span> : dash },
    { id: "type", label: t("Note type"), sort: "type", extra: true, cell: (row) => <LabelPill label={row.type} /> },
    { id: "assigned", label: t("Assigned to"), extra: true, cell: (row) => row.assigned_to?.name ?? dash },
    { id: "by", label: t("Created by"), extra: true, cell: (row) => row.by ?? t("Former staff") },
  ];
  const params = noteParams(filters).toString();
  const file = (format: string, ids?: number[]) => `/note-export?${noteQuery(filters)}&format=${format}${ids ? `&ids=${ids.join(",")}` : ""}`;
  return <>
    <ListTable list="note" label={t("Notes")} base={base} params={params} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", sort: "number", cell: (row) => row.id }}
      name={{ label: t("Title"), sort: "title", cell: (row) => <><Link href={`${base}/${row.id}`}>{row.title}</Link>
        {(row.pinned || row.private) && <span className="note-marks">{row.pinned && <Pin size={13} role="img" aria-label={t("Pinned")} />}{row.private && <Lock size={13} role="img" aria-label={t("Private")} />}</span>}
        <span className="row-links no-print"><Link href={`${base}/${row.id}`}>{t("View")}<span className="visually-hidden"> {row.title}</span></Link>
          {row.can_edit && <><Link href={`${base}/${row.id}/edit`}>{t("Edit")}<span className="visually-hidden"> {row.title}</span></Link>
            <button type="button" onClick={() => setAsking({ what: "share", rows: [row] })}>{t("Share")}<span className="visually-hidden"> {row.title}</span></button></>}
          {row.can_delete && <button type="button" className="danger-text" onClick={() => setAsking({ what: "delete", rows: [row] })}>{t("Delete")}<span className="visually-hidden"> {row.title}</span></button>}</span></> }}
      rowTitle={(row) => row.title}
      bulk={(chosen, clear) => <><Button type="button" size="compact" className="danger-text" onClick={() => setAsking({ what: "delete", rows: chosen, clear })}><Trash2 size={15} aria-hidden="true" />{t("Delete selected")}</Button>
        <Menu label={t("Export selected")} size="compact" align="start">{formats.map(([format, name]) => <a key={format} className="menu-item" href={file(format, chosen.map(({ id }) => id))} download>{name}</a>)}</Menu></>}
      exports={formats.map(([format, name]) => <a key={format} className="menu-item" href={file(format)} download>{name}</a>)} search={search} empty={empty} />
    {asking?.what === "delete" && createPortal(<DeletePrompt title={asking.rows.length === 1 ? t("Delete {name}?", { name: asking.rows[0].title }) : t("Move the {count} selected to Trash?", { count: asking.rows.length })}
      description={asking.rows.length === 1 ? t("It disappears from this page. An administrator can restore it.") : t("Notes somebody else wrote stay unless you are an administrator. An administrator can restore them from Trash.")}
      action={async (state, data) => { const result = await deleteNotes(asking.rows.map(({ id }) => id), state, data); if (result.saved) asking.clear?.(); return result; }} onClose={() => setAsking(null)} />, document.body)}
    {asking?.what === "share" && one && createPortal(<ShareNote id={one.id} title={one.title} link={one.link} onClose={() => setAsking(null)} />, document.body)}
    {asking?.what === "read" && one && createPortal(<NotePopup note={one} onClose={() => setAsking(null)} />, document.body)}
  </>;
}

/** The whole note over the list. */
function NotePopup({ note, onClose }: { note: NoteRow; onClose: () => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="send-dialog panel note-popup" aria-labelledby="note-popup-title" onClose={onClose}>
    <h2 id="note-popup-title">{note.title}</h2>
    <div className="kb-body note-text" dangerouslySetInnerHTML={{ __html: note.html }} />
    <div className="form-actions"><Button type="button" onClick={() => dialog.current?.close()}>{t("Close")}</Button><Link href={`${base}/${note.id}`} className={buttonClass({ variant: "primary" })}>{t("Open the note")}</Link></div>
  </dialog>;
}
