import Link from "@/platform/link";
import { Paperclip } from "lucide-react";
import { buttonClass, Panel } from "@/components/ui";
import { formatDate } from "@/lib/crm";
import { fileSize, type Attachment, type Reply, type TicketDetail } from "@/lib/support";
import { useT } from "#use-t";
import styles from "./support.module.css";

function Attachments({ ticket, files }: { ticket: number; files?: Attachment[] }) {
  const t = useT();
  if (!files?.length) return null;
  return <ul className={styles.attachments} aria-label={t("Attachments")}>
    {files.map((file) => <li key={file.id}><Paperclip size={14} aria-hidden="true" />
      <a href={`/support-attachment/${ticket}/${file.id}`} download>{file.name}</a> <span>{fileSize(file.size)}</span></li>)}
  </ul>;
}

/** The messages of a ticket. Customers read them from the first one down; staff see the last one on top, under the answer they write. */
export function Conversation({ ticket, replies, meta, files, base, newestFirst = false }: { ticket: number; replies: Reply[]; meta: TicketDetail["meta"]; files?: Attachment[]; base: string; newestFirst?: boolean }) {
  const t = useT();
  const later = meta.current_page > 1 ? Math.min(meta.current_page - 1, meta.last_page) : undefined, older = meta.current_page < meta.last_page;
  return <Panel className={styles.block}>
    <h2>{t("Conversation")}</h2>
    {newestFirst && replies.length > 1 && <p className="muted">{t("The newest message is on top.")}</p>}
    <ol className={styles.messages}>
      {(newestFirst ? [...replies].reverse() : replies).map((reply) => <li className={`${styles.message} ${reply.from_staff ? styles.staff : ""}`} key={reply.id}>
        <div className={styles.messageHeading}><strong>{reply.author}</strong><time dateTime={reply.created_at}>{formatDate(reply.created_at, t.locale)}</time></div>
        <p>{t(reply.message)}</p>
        <Attachments ticket={ticket} files={reply.attachments} />
      </li>)}
    </ol>
    {files?.length ? <div className={styles.earlier}><h3>{t("Files from the original ticket")}</h3><Attachments ticket={ticket} files={files} /></div> : null}
    {(later || older) && <nav aria-label={t("Conversation pages")} className="pager portal-pager">
      {older && <Link className={buttonClass({ size: "compact" })} href={`${base}?page=${meta.current_page + 1}`}>{t("Older messages")}</Link>}
      {later && <Link className={buttonClass({ size: "compact" })} href={`${base}?page=${later}`}>{t("Newer messages")}</Link>}
    </nav>}
  </Panel>;
}
