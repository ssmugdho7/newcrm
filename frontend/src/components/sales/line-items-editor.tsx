"use client";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { ArrowDown, ArrowUp, BookmarkPlus, Plus, X } from "lucide-react";
import { saveLineToPriceList } from "@/lib/price-list-actions";
import { Button, IconButton } from "@/components/ui";
import { PriceListPicker } from "./price-list-picker";
import { CalculatorButton } from "@/components/calculators/calculators";
import { formatQuantity, formatRate, lineCents, parseCents, parseSignedCents, previewTotals, taxLabel, usd, type LineTax, type SalesItem, type TaxRate } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

/** "" is an ordinary line; the others are offered beside the rest, counted in the total or not. */
type Choice = "" | "selected" | "left_out";
type Line = { id: number; description: string; details: string; unit: string; quantity: string; price: string; taxes: LineTax[]; choice: Choice };
const maxLines = 100;
const taxKey = (tax: LineTax) => `${tax.name}|${tax.rate_milli}`;

/** What a saved document or proposal already has. */
export type PricedLines = { items?: SalesItem[] | null; discount_cents?: number; discount_percent_bp?: number | null; adjustment_cents?: number; tax_basis_points?: number };
type Props = {
  document?: PricedLines; taxes: TaxRate[]; errors?: Record<string, string[]>;
  /** A proposal can do without lines; a document always has one. */
  optional?: boolean;
  /** What a new document starts with, such as the milestone being billed. */
  first?: { description: string; cents: number };
  /** Under the discount and tax, such as the payment schedule, which needs the total. */
  children?: (total: number) => ReactNode;
  /** Shown instead of the totals while there are no lines. */
  none?: ReactNode;
  /** After any change that isn't typed into a box, such as a removed line. */
  onChange?: () => void;
};

/** The priced lines of an estimate, invoice, credit note or proposal, with the discount, tax, adjustment and totals. */
export function LineItemsEditor({ document, taxes, errors, optional = false, first, none, children, onChange }: Props) {
  const t = useT();
  // A discount is a fixed amount or a percentage of the subtotal (worked out again when lines change).
  const [discountType, setDiscountType] = useState<"amount" | "percent">(document?.discount_percent_bp ? "percent" : "amount");
  const [adjustment, setAdjustment] = useState(document?.adjustment_cents ? (document.adjustment_cents / 100).toFixed(2) : "");
  const [discount, setDiscount] = useState(document?.discount_percent_bp ? String(document.discount_percent_bp / 100) : document?.discount_cents ? (document.discount_cents / 100).toFixed(2) : "");
  const [lineNote, setLineNote] = useState<{ id: number; saved?: boolean; message?: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const [taxRate, setTaxRate] = useState(document?.tax_basis_points ? String(document.tax_basis_points / 100) : "");
  const [items, setLines] = useState<Line[]>(() => (document?.items ?? (optional ? [] : [{ description: first?.description ?? "", quantity: 1, unit_cents: first?.cents ?? 0 }]))
    .map((item, id) => ({ id, description: item.description, details: item.details ?? "", unit: item.unit ?? "", quantity: formatQuantity(item.quantity), price: document?.items || item.unit_cents ? (item.unit_cents / 100).toFixed(2) : "", taxes: item.taxes ?? [], choice: item.optional ? item.selected ? "selected" : "left_out" : "" })));
  const setItems = (next: Line[] | ((current: Line[]) => Line[])) => { setLines(next); onChange?.(); };
  // Taxes staff can pick: the active list, plus any already on this document's lines.
  const choices = [...new Map([...taxes.filter((tax) => !tax.archived), ...items.flatMap((item) => item.taxes)].map((tax) => [taxKey(tax), { name: tax.name, rate_milli: tax.rate_milli }])).values()];
  const lineTaxes = items.some((item) => item.taxes.length > 0);
  const toggleTax = (line: Line, tax: LineTax) => update(line.id, { taxes: line.taxes.some((entry) => taxKey(entry) === taxKey(tax)) ? line.taxes.filter((entry) => taxKey(entry) !== taxKey(tax)) : [...line.taxes, tax].slice(0, 3) });
  const nextId = useRef(items.length);
  // Typing already reaches the form around this; only the buttons have to say that something changed.
  const update = (id: number, next: Partial<Line>) => setLines((current) => current.map((entry) => entry.id === id ? { ...entry, ...next } : entry));
  const blank = (): Line => ({ id: nextId.current++, description: "", details: "", unit: "", quantity: "1", price: "", taxes: [], choice: "" });
  const filled = (list: Line[]) => list.filter((item) => item.description.trim() || item.price.trim());
  // A blank first line is replaced rather than left empty above the new one.
  const addFilled = (line: Partial<Line>) => setItems((current) => [...filled(current), { ...blank(), ...line }].slice(0, maxLines));
  const insertAfter = (index: number) => setItems((current) => [...current.slice(0, index + 1), blank(), ...current.slice(index + 1)].slice(0, maxLines));
  const move = (index: number, by: -1 | 1) => setItems((current) => {
    const next = [...current];
    const [line] = next.splice(index, 1);
    next.splice(index + by, 0, line);
    return next;
  });
  const saveLine = (line: Line) => startSaving(async () => setLineNote({ id: line.id, ...(await saveLineToPriceList(line.description, line.price)) }));
  const fieldError = (name: string) => errors?.[name]?.[0] && <small className="field-error">{t(errors[name][0])}</small>;
  const lines = items.map((item) => ({ quantity: Number(item.quantity) || 0, unit_cents: parseCents(item.price) ?? 0, taxes: item.taxes, optional: item.choice !== "", selected: item.choice === "selected" }));
  const discountCents = discountType === "percent"
    ? Math.floor((previewTotals(lines, 0, 0).subtotal * Math.round((Number(discount) || 0) * 100) + 5000) / 10000)
    : parseCents(discount) ?? 0;
  const totals = previewTotals(lines, discountCents, lineTaxes ? 0 : Math.round((Number(taxRate) || 0) * 100), parseSignedCents(adjustment) ?? 0);

  return <>
    <div className="sales-lines-head"><h2>{t("Line items")}</h2>
      <span className="heading-actions"><PriceListPicker room={maxLines - filled(items).length} onAdd={(entry) => addFilled({ description: entry.description.slice(0, 200), details: entry.long_description ?? "", unit: entry.unit?.slice(0, 20) ?? "", price: (entry.rate_cents / 100).toFixed(2) })} />
        {items.length > 0 && <Button type="button" size="compact" disabled={items.length >= maxLines} onClick={() => setItems([blank(), ...items])}><Plus size={15} aria-hidden="true" />{t("Add line at top")}</Button>}</span></div>
    {fieldError("items")}
    <div className="sales-lines">
      {items.map((item, index) => <fieldset key={item.id} className={item.choice === "left_out" ? "sales-item left-out" : "sales-item"}>
        <legend className="visually-hidden">{t("Item {index}", { index: index + 1 })}</legend>
        <label className="field sales-desc">{t("Description")}<input name="description" required maxLength={200} value={item.description} onChange={(event) => update(item.id, { description: event.target.value })} placeholder={t("What's included")} /></label>
        <label className="field">{t("Qty")}<input type="number" name="quantity" required min="0.01" max="100000" step="0.01" inputMode="decimal" value={item.quantity} onChange={(event) => update(item.id, { quantity: event.target.value })} /></label>
        <label className="field">{t("Unit")}<input name="unit" maxLength={20} value={item.unit} placeholder={t("sq ft")} onChange={(event) => update(item.id, { unit: event.target.value })} /></label>
        <label className="field">{t("Unit price")}<span className="money-input"><span aria-hidden="true">$</span><input name="price" inputMode="decimal" required maxLength={12} value={item.price} placeholder="0.00" onChange={(event) => update(item.id, { price: event.target.value })} /></span></label>
        <p className="sales-line-amount" aria-label={t("Item {index} amount", { index: index + 1 })}>{usd(lineCents(Number(item.quantity) || 0, parseCents(item.price) ?? 0))}</p>
        <IconButton type="button" aria-label={t("Remove item {index}", { index: index + 1 })} disabled={!optional && items.length < 2} onClick={() => setItems(items.filter((entry) => entry.id !== item.id))}><X size={16} /></IconButton>
        <input type="hidden" name="line_taxes" value={JSON.stringify(item.taxes)} />
        <input type="hidden" name="line_choice" value={item.choice} />
        <label className="field sales-details"><span className="visually-hidden">{t("Long description of item {index}", { index: index + 1 })}</span><textarea name="details" rows={item.details ? 3 : 1} maxLength={5000} value={item.details} placeholder={t("Long description (optional)")} onChange={(event) => update(item.id, { details: event.target.value })} /></label>
        <div className="sales-item-tools">
          <span className="line-tools">
            <IconButton type="button" aria-label={t("Move item {index} up", { index: index + 1 })} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></IconButton>
            <IconButton type="button" aria-label={t("Move item {index} down", { index: index + 1 })} disabled={index === items.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></IconButton>
          </span>
          <Button type="button" size="compact" variant="ghost" disabled={items.length >= maxLines} onClick={() => insertAfter(index)}><Plus size={14} aria-hidden="true" />{t("Insert line below")}</Button>
          <Button type="button" size="compact" variant="ghost" disabled={saving || !item.description.trim() || parseCents(item.price) === null} onClick={() => saveLine(item)}><BookmarkPlus size={14} aria-hidden="true" />{t("Save to price list")}</Button>
          <label className="checkbox-row"><input type="checkbox" checked={item.choice !== ""} onChange={(event) => update(item.id, { choice: event.target.checked ? "selected" : "" })} /> {t("Optional")}</label>
          {item.choice !== "" && <label className="checkbox-row"><input type="checkbox" checked={item.choice === "selected"} onChange={(event) => update(item.id, { choice: event.target.checked ? "selected" : "left_out" })} /> {t("Count it in the total")}</label>}
          {lineNote?.id === item.id && lineNote.message && <small role={lineNote.saved ? "status" : "alert"} className={lineNote.saved ? "field-hint" : "field-error"}>{t(lineNote.message)}</small>}
        </div>
        {choices.length > 0 && <fieldset className="sales-item-taxes"><legend>{t("Taxes on item {index}", { index: index + 1 })}</legend>
          {choices.map((tax) => <label key={taxKey(tax)} className="checkbox-row"><input type="checkbox" checked={item.taxes.some((entry) => taxKey(entry) === taxKey(tax))}
            disabled={item.taxes.length >= 3 && !item.taxes.some((entry) => taxKey(entry) === taxKey(tax))} onChange={() => toggleTax(item, tax)} /> {taxLabel(tax)}</label>)}
        </fieldset>}
      </fieldset>)}
    </div>
    <div className="sales-line-actions"><Button type="button" size="compact" disabled={items.length >= maxLines} onClick={() => setItems([...items, blank()])}><Plus size={15} aria-hidden="true" />{items.length ? t("Add line at bottom") : t("Add line")}</Button>
      <CalculatorButton disabled={filled(items).length >= maxLines} onUse={(calculated) => addFilled({ description: calculated.description.slice(0, 200), quantity: String(calculated.quantity) })} /></div>
    {items.length === 0 && none ? none : <div className="sales-summary-grid">
      <div className="form-stack">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="discount">{t("Discount")}</label>
            <span className="discount-input">
              <select name="discount_type" aria-label={t("Discount type")} value={discountType} onChange={(event) => { setDiscountType(event.target.value === "percent" ? "percent" : "amount"); setDiscount(""); }}>
                <option value="amount">{t("$ amount")}</option><option value="percent">{t("% of subtotal")}</option></select>
              <span className={discountType === "percent" ? "money-input suffix" : "money-input"}>{discountType === "amount" && <span aria-hidden="true">$</span>}
                <input id="discount" name="discount" inputMode="decimal" maxLength={12} placeholder={discountType === "percent" ? "0" : "0.00"} value={discount} onChange={(event) => setDiscount(event.target.value)} />
                {discountType === "percent" && <span aria-hidden="true">%</span>}</span>
            </span>
            {fieldError("discount_cents")}{fieldError("discount_percent_bp")}
          </div>
          {lineTaxes ? <p className="field-hint">{t("Taxes come from the items. Clear them to use one rate for the whole document.")}</p>
            : <label className="field">{t("Tax rate (whole document)")}<span className="money-input suffix"><input name="tax_rate" inputMode="decimal" maxLength={5} placeholder="0" value={taxRate} onChange={(event) => setTaxRate(event.target.value)} /><span aria-hidden="true">%</span></span>{fieldError("tax_basis_points")}</label>}
          <label className="field">{t("Adjustment (optional)")}<span className="money-input"><span aria-hidden="true">$</span><input name="adjustment" inputMode="decimal" maxLength={14} placeholder="0.00" value={adjustment} onChange={(event) => setAdjustment(event.target.value)} aria-describedby="adjustment-hint" /></span>
            <small className="field-hint" id="adjustment-hint">{t("Added after tax. Use a minus sign to take an amount off, like −25.")}</small>{fieldError("adjustment_cents")}</label>
        </div>
        {children?.(totals.total)}
      </div>
      <dl className="sales-totals" aria-live="polite">
        <div><dt>{t("Subtotal")}</dt><dd>{usd(totals.subtotal)}</dd></div>
        {totals.discount > 0 && <div><dt>{t("Discount")}{discountType === "percent" && ` (${Number(discount)}%)`}</dt><dd>−{usd(totals.discount)}</dd></div>}
        {lineTaxes ? totals.taxes.map((row) => <div key={taxKey(row)}><dt>{row.name} ({formatRate(row.rate_milli)})</dt><dd>{usd(row.cents)}</dd></div>)
          : totals.tax > 0 && <div><dt>{t("Tax ({taxRate}%)", { taxRate: Number(taxRate) })}</dt><dd>{usd(totals.tax)}</dd></div>}
        {totals.adjustment !== 0 && <div><dt>{t("Adjustment")}</dt><dd>{totals.adjustment < 0 ? "−" : ""}{usd(Math.abs(totals.adjustment))}</dd></div>}
        <div className="grand"><dt>{t("Total")}</dt><dd>{usd(totals.total)}</dd></div>
      </dl>
    </div>}
  </>;
}
