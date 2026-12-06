"use client";

import { useActionState } from "react";
import { Plus } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteSavedReply, saveSavedReply } from "@/lib/saved-reply-actions";
import type { SavedReply, SavedReplyState } from "@/lib/saved-replies";

function Notice({ state }: { state: SavedReplyState }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

const fieldsHint = "Plain text, as it will appear in the ticket. {contact_firstname}, {contact_lastname}, {ticket_subject} and {email_signature} are filled in when it's inserted.";

function Fields({ reply, idPrefix }: { reply?: SavedReply; idPrefix: string }) {
  return <>
    <label className="field">Name<input name="name" required maxLength={191} defaultValue={reply?.name} placeholder="Visit moved for weather" /></label>
    <label className="field">Reply<textarea name="message" required maxLength={10000} defaultValue={reply?.message} aria-describedby={`${idPrefix}-hint`} /></label>
    <small className="field-hint" id={`${idPrefix}-hint`}>{fieldsHint}</small>
  </>;
}

function ReplyItem({ reply, editable }: { reply: SavedReply; editable: boolean }) {
  const [state, action, pending] = useActionState(saveSavedReply.bind(null, reply.id), {});
  const summary = <summary><strong>{reply.name}</strong><span>{reply.message}</span></summary>;
  if (!editable) return <li><details>{summary}<p className="saved-reply-preview">{reply.message}</p></details></li>;
  return <li><details>{summary}
    <form action={action} className="form-stack">
      <Fields reply={reply} idPrefix={`saved-reply-${reply.id}`} />
      <Notice state={state} />
      <div className="form-actions"><Button disabled={pending}>{pending ? "Saving…" : "Save reply"}</Button>
        <DeleteDialog quiet label="Delete" title={`Delete “${reply.name}”?`} description="Staff can no longer insert it. Tickets that already used it keep their text. This can't be undone."
          action={deleteSavedReply.bind(null, reply.id)} /></div>
    </form>
  </details></li>;
}

function AddReply() {
  const [state, action, pending] = useActionState(saveSavedReply.bind(null, null), {});
  return <details className="saved-reply-add" open={state.message !== undefined && !state.saved ? true : undefined}>
    <summary className="button secondary"><Plus size={16} aria-hidden="true" /> Add a saved reply</summary>
    <Panel><form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
      <Fields idPrefix="saved-reply-new" />
      <Notice state={state} />
      <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Add reply"}</Button></div>
    </form></Panel>
  </details>;
}

export function SavedRepliesPanel({ replies, editable }: { replies: SavedReply[]; editable: boolean }) {
  return <>
    {editable && <AddReply />}
    <Panel>{replies.length ? <ul className="saved-reply-list">{replies.map((reply) => <ReplyItem key={reply.id} reply={reply} editable={editable} />)}</ul>
      : <p className="muted">No saved replies match.</p>}</Panel>
  </>;
}
