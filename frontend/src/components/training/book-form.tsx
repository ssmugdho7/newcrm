"use client";

import { useActionState, useState } from "react";
import { Button, Panel } from "@/components/ui";
import { listError, PeoplePicker } from "@/components/people-picker";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteBook, saveBook } from "@/lib/training-actions";
import type { TrainingBook } from "@/lib/training";
import type { StaffMember } from "@/lib/crm";
import { useT } from "@/components/i18n-provider";

type Props = { book?: TrainingBook & { members?: StaffMember[] }; staff: StaffMember[] };

export function BookForm({ book, staff }: Props) {
  const t = useT();
  const [state, action, pending] = useActionState(saveBook.bind(null, book?.id ?? null), {});
  const [access, setAccess] = useState<"everyone" | "selected">(book && book.everyone === false ? "selected" : "everyone");
  const error = (name: string) => state.fields?.[name]?.[0];
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <label className="field">{t("Name")}<input name="name" required maxLength={191} defaultValue={book?.name} placeholder={t("Sales academy")}
      aria-invalid={Boolean(error("name")) || undefined} />
      {error("name") && <small className="field-error">{t(error("name"))}</small>}</label>
    <label className="field">{t("Description")} <span className="muted">{t("(optional)")}</span>
      <textarea name="description" rows={3} maxLength={2000} defaultValue={book?.description ?? ""} placeholder={t("What this book teaches and who it is for.")} /></label>
    <fieldset className="checkbox-group">
      <legend>{t("Which staff can read it")}</legend>
      <label className="checkbox-row"><input type="radio" name="access" value="everyone" checked={access === "everyone"} onChange={() => setAccess("everyone")} /> {t("Everyone on the team")}</label>
      <label className="checkbox-row"><input type="radio" name="access" value="selected" checked={access === "selected"} onChange={() => setAccess("selected")} /> {t("Only the people I choose (and whoever created the book)")}</label>
    </fieldset>
    {access === "selected" && <PeoplePicker search name="member_ids" legend={t("Readers")} options={staff} selected={(book?.members ?? []).map(({ id }) => id)}
      hint={t("People who manage training see every book anyway.")} error={listError(state.fields, "member_ids")} />}
    <fieldset className="checkbox-group">
      <legend>{t("Customers")}</legend>
      <label className="checkbox-row"><input type="checkbox" name="customer_visible" defaultChecked={book?.customer_visible ?? false} /> {t("Show this book in the customer portal (only its articles marked for customers)")}</label>
    </fieldset>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions">
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : book ? t("Save book") : t("Add book")}</Button>
    </div>
  </form>
  {book && <div className="form-actions form-actions-secondary">
    <DeleteDialog quiet label={t("Delete book")} title={t("Delete “{name}”?", { name: book.name })}
      description={t("Only an empty book can be deleted: move or delete its articles first. This can't be undone.")} action={deleteBook.bind(null, book.id)} />
  </div>}
  </Panel>;
}
