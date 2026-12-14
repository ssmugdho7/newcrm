"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { createBudget } from "@/lib/accounting-extras-actions";

/** A budget covers one financial year; it can start empty or from last year's actual figures. */
export function NewBudgetForm({ currentYear, yearStartMonth }: { currentYear: number; yearStartMonth: string }) {
  const [state, action, pending] = useActionState(createBudget, {});
  const years = [currentYear - 1, currentYear, currentYear + 1];
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  return <form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">Name<input name="name" required maxLength={120} defaultValue={`Budget ${currentYear}`} />{error("name")}</label>
      <label className="field">Financial year starting<select name="year" defaultValue={currentYear}>{years.map((year) => <option key={year} value={year}>{yearStartMonth} {year}</option>)}</select>{error("year")}</label>
    </div>
    <fieldset className="checkbox-group"><legend>Start from</legend>
      <label className="checkbox-row"><input type="radio" name="fill" value="last_year" defaultChecked />Last year&apos;s actual figures, month by month</label>
      <label className="checkbox-row"><input type="radio" name="fill" value="blank" />An empty budget</label>
    </fieldset>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? "Creating…" : "Create budget"}</Button></div>
  </form>;
}
