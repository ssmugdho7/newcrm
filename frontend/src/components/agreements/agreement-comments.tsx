"use client";

import { useActionState, useRef, useState } from "react";
import { MessageSquare } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, Panel } from "@/components/ui";
import { deleteAgreementComment, type CommentState } from "@/lib/agreement-actions";
import { commentTime, type AgreementComment } from "@/lib/agreements";
import { initials } from "@/lib/crm";
import { useT } from "@/components/i18n-provider";

type Props = {
  comments: AgreementComment[];
  /** Sends a comment; leave out to show the thread read-only. */
  action?: (state: CommentState, data: FormData) => Promise<CommentState>;
  /** The agreement id, when staff may delete comments. */
  removableFrom?: number;
  audience: "staff" | "customer";
  askName?: boolean;
};

/** The conversation on a contract or proposal, shared by staff, the portal and the emailed link. */
export function AgreementComments({ comments, action, removableFrom, audience, askName = false }: Props) {
  const [state, formAction, pending] = useActionState<CommentState, FormData>(action ?? (async () => ({})), {});
  const [draft, setDraft] = useState("");
  const t = useT();
  const form = useRef<HTMLFormElement>(null);
  const hint = audience === "staff" ? t("The customer can read these and gets an email, unless this is still a draft.") : t("The team gets your comment right away.");
  return <Panel className="work-panel agreement-comments no-print" aria-labelledby="agreement-comments-heading">
    <header className="work-heading"><MessageSquare size={17} aria-hidden="true" /><h2 id="agreement-comments-heading">{t("Comments")}</h2>{comments.length > 0 && <span className="work-count">{comments.length}</span>}</header>
    {comments.length ? <ol className="comment-thread">{comments.map((comment) => <li key={comment.id}>
      <span className={`avatar tone-${comment.from_customer ? 1 : 3}`} aria-hidden="true">{initials(comment.author)}</span>
      <div><p className="comment-meta"><strong>{comment.author}</strong>{audience === "staff" && comment.from_customer && <span className="pill pill-open">{t("Customer")}</span>}<time dateTime={comment.created_at}>{commentTime(comment.created_at, t.locale)}</time></p>
        <p className="comment-body">{comment.body}</p>
        {comment.can_delete && removableFrom !== undefined && <DeleteDialog quiet label={t("Delete")} title={t("Delete this comment?")} description={t("The customer will no longer see it. This can't be undone.")} action={deleteAgreementComment.bind(null, removableFrom, comment.id)} />}</div>
    </li>)}</ol> : <p className="work-empty">{audience === "staff" ? t("No comments yet.") : t("No comments yet. Ask a question about this document here.")}</p>}
    {action && <form ref={form} action={async (data) => { await formAction(data); setDraft(""); }} className="comment-form">
      {askName && <label className="field">{t("Your name (optional)")}<input name="author" maxLength={120} autoComplete="name" /></label>}
      <label className="field">{t("Comment")}
        <textarea name="body" rows={3} maxLength={5000} required value={draft} onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && draft.trim()) { event.preventDefault(); form.current?.requestSubmit(); } }} /></label>
      <div className="comment-actions"><small>{hint}</small><Button type="submit" variant="primary" size="compact" disabled={pending || !draft.trim()}>{pending ? t("Sending…") : t("Send comment")}</Button></div>
    </form>}
    {state.message && !state.saved && <p className="field-error" role="alert">{t(state.message)}</p>}
  </Panel>;
}
