"use client";

import { useActionState } from "react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { RichTextEditor } from "./rich-text-editor";
import { deleteArticle, saveArticle } from "@/lib/knowledge-base-actions";
import type { KbArticle, KbGroup } from "@/lib/knowledge-base";

export function ArticleForm({ article, groups, defaultGroup }: { article?: KbArticle; groups: KbGroup[]; defaultGroup?: number }) {
  const [state, action, pending] = useActionState(saveArticle.bind(null, article?.id ?? null), {});
  const error = (name: string) => state.fields?.[name]?.[0];
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <label className="field">Title<input name="subject" required maxLength={191} defaultValue={article?.subject} placeholder="How do I pay an invoice online?"
      aria-invalid={Boolean(error("subject")) || undefined} />
      {error("subject") && <small className="field-error">{error("subject")}</small>}</label>
    <label className="field">Group
      <select name="knowledge_base_group_id" required defaultValue={article?.group.id ?? defaultGroup ?? ""} aria-invalid={Boolean(error("knowledge_base_group_id")) || undefined}>
        <option value="" disabled>Pick a group</option>
        {groups.map((group) => <option key={group.id} value={group.id}>{group.name}{group.active ? "" : " (hidden)"}</option>)}
      </select>
      {error("knowledge_base_group_id") && <small className="field-error">{error("knowledge_base_group_id")}</small>}</label>
    <RichTextEditor name="body" label="Article" defaultValue={article?.body ?? ""} invalid={Boolean(error("body"))} describedBy={error("body") ? "article-body-error" : "article-body-hint"} />
    {error("body") ? <small className="field-error" id="article-body-error">{error("body")}</small>
      : <small className="field-hint" id="article-body-hint">Pasted text arrives without formatting. Links open in a new tab for readers.</small>}
    <fieldset className="checkbox-group">
      <legend>Who can read it</legend>
      <label className="checkbox-row"><input type="checkbox" name="active" defaultChecked={article?.active ?? true} /> Published (turn off to keep it as a draft)</label>
      <label className="checkbox-row"><input type="checkbox" name="staff_only" defaultChecked={article?.staff_only ?? false} /> Staff only (customers and visitors never see it)</label>
    </fieldset>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div className="form-actions">
      <Button variant="primary" disabled={pending}>{pending ? "Saving…" : article ? "Save article" : "Add article"}</Button>
    </div>
  </form>
  {/* Outside the edit form: the dialog has its own form, and forms can't be nested. */}
  {article && <div className="form-actions form-actions-secondary">
    <DeleteDialog quiet label="Delete article" title={`Delete “${article.subject}”?`}
      description="It disappears for staff and customers at once, and its link stops working. This can't be undone." action={deleteArticle.bind(null, article.id)} />
  </div>}
  </Panel>;
}
