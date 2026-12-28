"use client";

import Link from "@/platform/link";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Pencil, Share2 } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { Button, buttonClass } from "@/components/ui";
import { deleteNotePage } from "@/lib/note-actions";
import type { NoteRow } from "@/lib/notes";
import { ShareNote } from "./note-parts";

/** Edit, share and delete on the page of one note. */
export function NoteButtons({ note }: { note: NoteRow }) {
  const t = useT();
  const [sharing, setSharing] = useState(false);
  return <div className="contract-actions no-print">
    {note.can_edit && <><Link href={`/admin/notes/${note.id}/edit`} className={buttonClass({ variant: "primary" })}><Pencil size={16} aria-hidden="true" />{t("Edit")}</Link>
      <Button type="button" onClick={() => setSharing(true)}><Share2 size={16} aria-hidden="true" />{t("Share")}</Button></>}
    {note.can_delete && <DeleteDialog label={t("Delete")} title={t("Delete {name}?", { name: note.title })} description={t("It moves to Trash. An administrator can restore it.")} action={deleteNotePage.bind(null, note.id)} />}
    {sharing && createPortal(<ShareNote id={note.id} title={note.title} link={note.link} onClose={() => setSharing(false)} />, document.body)}
  </div>;
}
