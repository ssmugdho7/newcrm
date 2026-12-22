"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calculator as CalculatorIcon, Plus, X } from "lucide-react";
import { Button } from "@/components/ui";
import { calculators, readNumber, type CalcResult, type CalculatorKey } from "@/lib/calculators";
import { useT } from "@/components/i18n-provider";

export type CalculatedLine = { description: string; quantity: number };

/**
 * Job estimating calculators (area, roofing, concrete, paint, drywall). With onUse, the result can be added to the
 * document being edited as a line: the description says what was measured, the quantity is the result, the price is left to fill.
 */
export function Calculators({ onUse }: { onUse?: (line: CalculatedLine) => void }) {
  const t = useT();
  const [key, setKey] = useState<CalculatorKey>("area");
  const calculator = calculators.find((entry) => entry.key === key)!;
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(calculator.fields.map((field) => [field.name, field.initial ?? ""])));
  const [used, setUsed] = useState<string | null>(null);
  const groupId = useId();

  function choose(next: CalculatorKey) {
    const target = calculators.find((entry) => entry.key === next)!;
    setKey(next);
    setValues(Object.fromEntries(target.fields.map((field) => [field.name, field.initial ?? ""])));
    setUsed(null);
  }

  const errors: Record<string, string> = {};
  const numbers: Record<string, number> = {};
  let complete = true;
  for (const field of calculator.fields) {
    const raw = values[field.name] ?? "";
    const read = readNumber(raw, field, t);
    if (typeof read === "number") numbers[field.name] = read;
    else if (read === null) numbers[field.name] = 0;
    else {
      complete = false;
      // An empty box isn't an error until something else is filled in.
      if (raw.trim() !== "") errors[field.name] = read;
    }
  }
  const outcome: CalcResult | string | null = complete ? calculator.compute(numbers, t) : null;
  const result = typeof outcome === "object" ? outcome : null;
  const lineable = result !== null && result.quantity >= 0.01 && result.quantity <= 100000;

  return <div className="calculators">
    <fieldset className="segmented-choice calc-tabs"><legend>{t("Calculator")}</legend>
      {calculators.map((entry) => <label key={entry.key} className={entry.key === key ? "selected" : undefined}>
        <input type="radio" name={`${groupId}-calculator`} value={entry.key} checked={entry.key === key} onChange={() => choose(entry.key)} />{t(entry.title)}</label>)}
    </fieldset>
    <p className="field-hint">{t(calculator.blurb)}</p>
    <div className="form-grid calc-fields">
      {calculator.fields.map((field) => <label key={`${key}-${field.name}`} className="field">{t(field.label)}
        <span className={field.unit ? "money-input suffix" : undefined}>
          <input name={`calc_${field.name}`} inputMode="decimal" autoComplete="off" maxLength={12} placeholder={field.placeholder ? t(field.placeholder) : "0"} value={values[field.name] ?? ""}
            aria-invalid={errors[field.name] ? true : undefined} onChange={(event) => { setValues({ ...values, [field.name]: event.target.value }); setUsed(null); }} />
          {field.unit && <span aria-hidden="true">{t(field.unit)}</span>}
        </span>
        {errors[field.name] && <small className="field-error">{errors[field.name]}</small>}
      </label>)}
    </div>
    <div className="calc-result" aria-live="polite">
      {result ? <>
        <p className="calc-headline"><span className="visually-hidden">{t("Result:")} </span>{result.headline}</p>
        <ul>{result.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
        {onUse && <div className="form-actions customize-actions">
          <Button type="button" variant="primary" disabled={!lineable} onClick={() => { onUse({ description: result.line, quantity: result.quantity }); setUsed(result.headline); }}>
            <Plus size={15} aria-hidden="true" /> {t("Add as a line")}</Button>
          {!lineable && <small className="field-hint">{t("A line can hold a quantity from 0.01 to 100,000.")}</small>}
          {used && <small className="field-hint" role="status">{t("Added {used}. Fill in the price on the new line.", { used })}</small>}
        </div>}
      </> : <p className="muted">{typeof outcome === "string" ? outcome : t("Fill in the measurements to see the result.")}</p>}
    </div>
  </div>;
}

/** "Calculators" on the estimate and invoice editor. Rendered at the end of the page so its inputs never submit the document form. */
export function CalculatorButton({ onUse, disabled }: { onUse: (line: CalculatedLine) => void; disabled?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" size="compact" disabled={disabled} onClick={() => setOpen(true)}><CalculatorIcon size={15} aria-hidden="true" />{t("Calculators")}</Button>
    {open && createPortal(<CalculatorDialog onClose={() => setOpen(false)} onUse={onUse} />, document.body)}
  </>;
}

function CalculatorDialog({ onClose, onUse }: { onClose: () => void; onUse: (line: CalculatedLine) => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const instance = dialog.current;
    if (instance && !instance.open) instance.showModal();
  }, []);
  return <dialog ref={dialog} className="saved-reply-dialog panel calc-dialog" aria-labelledby={titleId} onClose={onClose}>
    <div className="saved-reply-head">
      <h2 id={titleId}>{t("Calculators")}</h2>
      <button type="button" className="icon-button" aria-label={t("Close")} onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /></button>
    </div>
    <Calculators onUse={onUse} />
  </dialog>;
}
