"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { createBudget } from "@/lib/accounting-extras-actions";
import { useT } from "@/components/i18n-provider";

/** A budget covers one financial year; it can start empty or from last year's actual figures. */
export function NewBudgetForm({ currentYear, yearStartMonth }: { currentYear: number; yearStartMonth: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(createBudget, {});
  const years = [currentYear - 1, currentYear, currentYear + 1];
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  return <form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">{t("Name")}<input name="name" required maxLength={120} defaultValue={`Budget ${currentYear}`} />{error("name")}</label>
      <label className="field">{t("Financial year starting")}<select name="year" defaultValue={currentYear}>{years.map((year) => <option key={year} value={year}>{yearStartMonth} {year}</option>)}</select>{error("year")}</label>
    </div>
    <fieldset className="checkbox-group"><legend>{t("Start from")}</legend>
      <label className="checkbox-row"><input type="radio" name="fill" value="last_year" defaultChecked />{t("Last year's actual figures, month by month")}</label>
      <label className="checkbox-row"><input type="radio" name="fill" value="blank" />{t("An empty budget")}</label>
    </fieldset>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? t("Creating…") : t("Create budget")}</Button></div>
  </form>;
}
