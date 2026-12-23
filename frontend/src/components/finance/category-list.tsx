"use client";

import { useActionState, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui";
import { orderExpenseCategories, removeExpenseCategory, saveExpenseCategory } from "@/lib/expense-actions";
import type { ExpenseCategory } from "@/lib/finance";

export type CategoryRow = ExpenseCategory & { id: number; can_delete: boolean };

function CategoryForm({ category }: { category?: CategoryRow }) {
  const t = useT();
  const [name, setName] = useState(category?.name ?? "");
  const [state, action, busy] = useActionState(async (previous: Awaited<ReturnType<typeof saveExpenseCategory>>, data: FormData) => {
    const result = await saveExpenseCategory(category?.id ?? null, previous, data);
    if (result.saved && !category) setName("");
    return result;
  }, {});
  return <form action={action} onReset={(event) => event.preventDefault()}>
    <label className="field">{t("Name")}<input name="name" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} aria-label={t("Name for {label}", { label: category ? t(category.name) : t("new category") })} /></label>
    <Button type="submit" size="compact" variant={category ? "secondary" : "primary"} disabled={busy}>{category ? (busy ? t("Saving…") : t("Save")) : <><Plus size={14} aria-hidden="true" />{busy ? t("Adding…") : t("Add")}</>}</Button>
    {state.message && <small className="field-error" role="alert">{t(state.message)}</small>}
    {state.saved && <small className="visually-hidden" role="status">{t("Saved")}</small>}
  </form>;
}

/** The company's own expense categories, in the order they are offered. */
export function CategoryList({ categories }: { categories: CategoryRow[] }) {
  const t = useT();
  const [busy, start] = useTransition();
  const [message, setMessage] = useState<string>();
  const move = (index: number, by: number) => start(async () => {
    const ids = categories.map(({ id }) => id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    setMessage((await orderExpenseCategories(ids)).message);
  });
  return <>{message && <p className="notice error" role="alert">{t(message)}</p>}
    <ul className="option-list">{categories.map((category, index) => <li key={category.id}>
      <CategoryForm category={category} />
      <span className="option-order"><Button type="button" size="compact" variant="ghost" disabled={busy || index === 0} aria-label={t("Move {name} up", { name: t(category.name) })} onClick={() => move(index, -1)}><ArrowUp size={14} aria-hidden="true" /></Button>
        <Button type="button" size="compact" variant="ghost" disabled={busy || index === categories.length - 1} aria-label={t("Move {name} down", { name: t(category.name) })} onClick={() => move(index, 1)}><ArrowDown size={14} aria-hidden="true" /></Button>
        {category.can_delete ? <DeleteDialog label={t("Remove")} title={t("Remove {name}?", { name: t(category.name) })} quiet description={t("Only a category no expense uses can be removed.")} action={removeExpenseCategory.bind(null, category.id)} /> : <small className="muted">{t("In use")}</small>}</span>
    </li>)}<li><CategoryForm /></li></ul></>;
}
