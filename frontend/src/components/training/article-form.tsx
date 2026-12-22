"use client";

import { useActionState } from "react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { RichTextEditor } from "@/components/knowledge-base/rich-text-editor";
import { deleteTrainingArticle, saveTrainingArticle } from "@/lib/training-actions";
import type { TrainingArticle, TrainingBook } from "@/lib/training";
import { useT } from "@/components/i18n-provider";

export function TrainingArticleForm({ article, books, defaultBook }: { article?: TrainingArticle; books: TrainingBook[]; defaultBook?: number }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveTrainingArticle.bind(null, article?.id ?? null), {});
  const error = (name: string) => state.fields?.[name]?.[0];
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <label className="field">{t("Title")}<input name="title" required maxLength={191} defaultValue={article?.title} placeholder={t("How to log a new lead")}
      aria-invalid={Boolean(error("title")) || undefined} />
      {error("title") && <small className="field-error">{t(error("title"))}</small>}</label>
    <label className="field">{t("Book")}
      <select name="training_book_id" required defaultValue={article?.book.id ?? defaultBook ?? ""} aria-invalid={Boolean(error("training_book_id")) || undefined}>
        <option value="" disabled>{t("Pick a book")}</option>
        {books.map((book) => <option key={book.id} value={book.id}>{book.name}</option>)}
      </select>
      {error("training_book_id") && <small className="field-error">{t(error("training_book_id"))}</small>}</label>
    <label className="field">{t("Summary")} <span className="muted">{t("(optional)")}</span>
      <textarea name="summary" rows={2} maxLength={500} defaultValue={article?.own_summary ?? ""} placeholder={t("One or two sentences shown in the book's list.")} /></label>
    <RichTextEditor name="body" label={t("Article")} defaultValue={article?.body ?? ""} invalid={Boolean(error("body"))} describedBy={error("body") ? "training-body-error" : "training-body-hint"} />
    {error("body") ? <small className="field-error" id="training-body-error">{t(error("body"))}</small>
      : <small className="field-hint" id="training-body-hint">{t("Pasted text arrives without formatting. YouTube and Vimeo links can be embedded as videos.")}</small>}
    <fieldset className="checkbox-group">
      <legend>{t("Who can read it")}</legend>
      <label className="checkbox-row"><input type="checkbox" name="published" defaultChecked={article?.published ?? true} /> {t("Published (turn off to keep it as a draft only training managers see)")}</label>
      <label className="checkbox-row"><input type="checkbox" name="for_customers" defaultChecked={article?.for_customers ?? false} /> {t("For customers too (shown in the portal when its book is shown to customers)")}</label>
    </fieldset>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions">
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : article ? t("Save article") : t("Add article")}</Button>
    </div>
  </form>
  {article && <div className="form-actions form-actions-secondary">
    <DeleteDialog quiet label={t("Delete article")} title={t("Delete “{title}”?", { title: article.title })}
      description={t("It disappears for everyone at once. This can't be undone.")} action={deleteTrainingArticle.bind(null, article.id, article.book.id)} />
  </div>}
  </Panel>;
}
