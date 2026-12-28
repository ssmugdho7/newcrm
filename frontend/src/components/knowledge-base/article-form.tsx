"use client";

import { useActionState } from "react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { ManagedField } from "@/components/lists/managed-field";
import { RichTextEditor } from "./rich-text-editor";
import { deleteArticle, saveArticle } from "@/lib/knowledge-base-actions";
import type { KbArticle, KbGroup } from "@/lib/knowledge-base";
import { useT } from "@/components/i18n-provider";

export function ArticleForm({ article, groups, defaultGroup }: { article?: KbArticle; groups: KbGroup[]; defaultGroup?: number }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveArticle.bind(null, article?.id ?? null), {});
  const error = (name: string) => state.fields?.[name]?.[0];
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <label className="field">{t("Title")}<input name="subject" required maxLength={191} defaultValue={article?.subject} placeholder={t("How do I pay an invoice online?")}
      aria-invalid={Boolean(error("subject")) || undefined} />
      {error("subject") && <small className="field-error">{t(error("subject"))}</small>}</label>
    <ManagedField list="article-groups" label={t("Group")} name="knowledge_base_group_id" required start={String(article?.group.id ?? defaultGroup ?? "")} invalid={Boolean(error("knowledge_base_group_id"))}
      first={<option value="" disabled>{t("Pick a group")}</option>} options={groups.map((group) => ({ value: String(group.id), label: group.active ? group.name : `${group.name} ${t("(hidden)")}` }))}>
      {error("knowledge_base_group_id") && <small className="field-error">{t(error("knowledge_base_group_id"))}</small>}</ManagedField>
    <RichTextEditor name="body" label={t("Article")} defaultValue={article?.body ?? ""} invalid={Boolean(error("body"))} describedBy={error("body") ? "article-body-error" : "article-body-hint"} />
    {error("body") ? <small className="field-error" id="article-body-error">{t(error("body"))}</small>
      : <small className="field-hint" id="article-body-hint">{t("Pasted text arrives without formatting. Links open in a new tab for readers.")}</small>}
    <fieldset className="checkbox-group">
      <legend>{t("Who can read it")}</legend>
      <label className="checkbox-row"><input type="checkbox" name="active" defaultChecked={article?.active ?? true} /> {t("Published (turn off to keep it as a draft)")}</label>
      <label className="checkbox-row"><input type="checkbox" name="staff_only" defaultChecked={article?.staff_only ?? false} /> {t("Staff only (customers and visitors never see it)")}</label>
    </fieldset>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions">
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : article ? t("Save article") : t("Add article")}</Button>
    </div>
  </form>
  {/* Outside the edit form: the dialog has its own form, and forms can't be nested. */}
  {article && <div className="form-actions form-actions-secondary">
    <DeleteDialog quiet label={t("Delete article")} title={t("Delete “{subject}”?", { subject: article.subject })}
      description={t("It disappears for staff and customers at once, and its link stops working. This can't be undone.")} action={deleteArticle.bind(null, article.id)} />
  </div>}
  </Panel>;
}
