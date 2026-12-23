"use client";
import { useActionState, useRef, useState, useTransition, type FormEvent } from "react";
import { CalendarRange, Plus, Repeat, Send, X } from "lucide-react";
import { PartyPicker } from "@/components/agreements/party-picker";
import { Button, IconButton, Panel } from "@/components/ui";
import { findCustomers, salesOptions, saveSalesDocument } from "@/lib/sales-actions";
import { LineItemsEditor } from "./line-items-editor";
import { instalmentAmounts, parseCents, recurrenceLabels, salesKinds, salesLabels, schedulePresets, todayInNewYork, usd, type SalesDocument, type SalesKind, type SalesOptions, type TaxRate } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

type Step = { id: number; label: string; type: "percent" | "amount"; percent: string; days: string };

/** Splits the total into instalments: fixed amounts (a down payment) first, then percentages of what is left. */
function ScheduleEditor({ document, total, error }: { document?: SalesDocument; total: number; error?: string }) {
  const t = useT();
  const [split, setSplit] = useState(Boolean(document?.schedule?.length));
  const nextId = useRef(100);
  const [steps, setSteps] = useState<Step[]>(() => document?.schedule?.length
    ? document.schedule.map((step, id) => step.fixed_cents
      ? { id, label: step.label, type: "amount" as const, percent: (step.fixed_cents / 100).toFixed(2), days: step.due_days === null ? "" : String(step.due_days) }
      : { id, label: step.label, type: "percent" as const, percent: String((step.percent_bp ?? 0) / 100), days: step.due_days === null ? "" : String(step.due_days) })
    : schedulePresets[0].steps.map((step, id) => ({ id, ...step, type: step.type ?? "percent" })));
  const parsed = steps.map((step) => ({ type: step.type, cents: step.type === "amount" ? parseCents(step.percent) ?? 0 : 0, percent: step.type === "percent" ? Number(step.percent) || 0 : 0 }));
  const amounts = instalmentAmounts(parsed, total);
  const fixed = parsed.reduce((sum, step) => sum + step.cents, 0);
  const percentSum = parsed.reduce((sum, step) => sum + step.percent, 0);
  const hasPercent = parsed.some((step) => step.type === "percent");
  const ok = hasPercent ? Math.abs(percentSum - 100) < 0.005 && fixed <= total : fixed === total;
  const hint = hasPercent
    ? fixed > 0 ? ok ? t("Fixed amounts: {amount}. Percentages share the remaining {amount2} and add up to {percentSum}%.", { amount: usd(fixed), amount2: usd(Math.max(total - fixed, 0)), percentSum: Math.round(percentSum * 100) / 100 }) : fixed > total ? t("Fixed amounts: {amount}. Percentages share the remaining {amount2} and add up to {percentSum}%. The fixed amounts are more than the total.", { amount: usd(fixed), amount2: usd(Math.max(total - fixed, 0)), percentSum: Math.round(percentSum * 100) / 100 }) : t("Fixed amounts: {amount}. Percentages share the remaining {amount2} and add up to {percentSum}%. They need to add up to 100%.", { amount: usd(fixed), amount2: usd(Math.max(total - fixed, 0)), percentSum: Math.round(percentSum * 100) / 100 }) : ok ? t("Percentages add up to {percentSum}%.", { percentSum: Math.round(percentSum * 100) / 100 }) : fixed > total ? t("Percentages add up to {percentSum}%. The fixed amounts are more than the total.", { percentSum: Math.round(percentSum * 100) / 100 }) : t("Percentages add up to {percentSum}%. They need to add up to 100%.", { percentSum: Math.round(percentSum * 100) / 100 })
    : ok ? t("Fixed amounts add up to {amount}.", { amount: usd(fixed) }) : t("Fixed amounts add up to {amount} of {amount2}. They need to add up to the total.", { amount: usd(fixed), amount2: usd(total) });
  const change = (id: number, update: Partial<Step>) => setSteps(steps.map((step) => step.id === id ? { ...step, ...update } : step));
  return <fieldset className="recurring-box schedule-box">
    <legend><CalendarRange size={15} aria-hidden="true" /> {t("Payment schedule")}</legend>
    <label className="checkbox-row"><input type="checkbox" name="split" checked={split} onChange={(event) => setSplit(event.target.checked)} /> {t("Split into instalments (down payment, progress, balance)")}</label>
    {split && <>
      <span className="chip-row" aria-label={t("Common schedules")}>{schedulePresets.map((preset) => <button type="button" className="chip" key={preset.label}
        onClick={() => setSteps(preset.steps.map((step) => ({ id: nextId.current++, ...step, type: step.type ?? "percent" })))}>{t(preset.label)}</button>)}</span>
      {steps.map((step, index) => <fieldset className="schedule-step" key={step.id}>
        <legend className="visually-hidden">{t("Instalment {index}", { index: index + 1 })}</legend>
        <label className="field">{t("Instalment")}<input name="schedule_label" required maxLength={60} value={step.label} onChange={(event) => change(step.id, { label: event.target.value })} /></label>
        <div className="field">
          <label htmlFor={`schedule-share-${step.id}`}>{step.type === "amount" ? t("Amount") : t("Share of the rest")}</label>
          <span className="discount-input">
            <select name="schedule_type" aria-label={t("Instalment {index} type", { index: index + 1 })} value={step.type} onChange={(event) => change(step.id, { type: event.target.value === "amount" ? "amount" : "percent", percent: "" })}>
              <option value="percent">%</option><option value="amount">{t("$ fixed")}</option></select>
            <span className={step.type === "percent" ? "money-input suffix" : "money-input"}>{step.type === "amount" && <span aria-hidden="true">$</span>}
              <input id={`schedule-share-${step.id}`} name="schedule_percent" inputMode="decimal" required maxLength={12} placeholder={step.type === "amount" ? "0.00" : "0"} value={step.percent} onChange={(event) => change(step.id, { percent: event.target.value })} />
              {step.type === "percent" && <span aria-hidden="true">%</span>}</span>
          </span>
        </div>
        <label className="field">{t("Due (days after issue)")}<input name="schedule_days" inputMode="numeric" maxLength={4} placeholder={t("No date")} value={step.days} onChange={(event) => change(step.id, { days: event.target.value })} /></label>
        <p className="sales-line-amount" aria-label={t("Instalment {index} amount", { index: index + 1 })}>{usd(amounts[index] ?? 0)}{step.days === "0" && <small> {t("due today")}</small>}</p>
        <IconButton type="button" aria-label={t("Remove instalment {index}", { index: index + 1 })} disabled={steps.length < 3} onClick={() => setSteps(steps.filter((entry) => entry.id !== step.id))}><X size={16} /></IconButton>
      </fieldset>)}
      <div><Button type="button" size="compact" disabled={steps.length >= 12} onClick={() => setSteps([...steps, { id: nextId.current++, label: "", type: "percent", percent: "", days: "" }])}><Plus size={15} aria-hidden="true" />{t("Add instalment")}</Button></div>
      <small className={ok ? "field-hint" : "field-error"} role="status">{t("{hint} Use 0 days for an amount due on the issue date, and leave days blank for a stage with no date, like completion.", { hint })}</small>
      {error && <small className="field-error">{t(error)}</small>}
    </>}
  </fieldset>;
}

type FormProps = {
  document?: SalesDocument; customer?: { id: number; name: string } | null; kind?: SalesKind; project?: number | null;
  taxes?: TaxRate[]; options: SalesOptions;
  /** The contract it is made from, with the milestone being billed as its first line. */
  contract?: { id: number; number: string; title: string; line?: { description: string; cents: number } };
};

export function SalesForm({ document, customer: startCustomer = null, kind: startKind = "invoice", project: startProject = null, taxes = [], options: startOptions, contract }: FormProps) {
  const t = useT();
  const [state, action, pending] = useActionState(saveSalesDocument.bind(null, document?.id ?? null), {});
  const [customer, setCustomer] = useState(document?.customer ?? startCustomer);
  const [options, setOptions] = useState(startOptions);
  const [project, setProject] = useState(String(document?.project?.id ?? startProject ?? ""));
  const [kind, setKind] = useState<SalesKind>(document?.kind ?? startKind);
  const [notes, setNotes] = useState(document?.notes ?? (document ? "" : startOptions.defaults[startKind]?.notes ?? ""));
  const [terms, setTermsText] = useState(document?.terms ?? (document ? "" : startOptions.defaults[startKind]?.terms ?? ""));
  const [issueDate, setIssueDate] = useState(document?.issue_date ?? todayInNewYork());
  const [dueDate, setDueDate] = useState(document?.due_date ?? "");
  const [, startLoading] = useTransition();
  const [, startSubmit] = useTransition();
  const [recurrence, setRecurrence] = useState(document?.recurrence ?? "");
  const [endsOn, setEndsOn] = useState(document?.recurrence_ends_on ?? "");
  const fieldError = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  const setTerms = (days: number) => {
    const base = new Date(`${issueDate || todayInNewYork()}T00:00:00Z`);
    base.setUTCDate(base.getUTCDate() + days);
    setDueDate(base.toISOString().slice(0, 10));
  };
  const chooseKind = (next: SalesKind) => {
    // The usual texts follow the kind, unless somebody already wrote their own.
    if (notes === (options.defaults[kind]?.notes ?? "")) setNotes(options.defaults[next]?.notes ?? "");
    if (terms === (options.defaults[kind]?.terms ?? "")) setTermsText(options.defaults[next]?.terms ?? "");
    setKind(next);
  };
  const chooseCustomer = (next: { id: number; name: string } | null) => {
    setCustomer(next);
    setProject("");
    if (next) startLoading(async () => { const found = await salesOptions(next.id); if (found) setOptions(found); });
    else setOptions({ ...options, projects: [], contacts: [] });
  };
  // Sent by hand, so what was typed stays when something has to be corrected.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startSubmit(() => action(data));
  };
  const agent = document?.sale_agent;
  const team = agent && !options.team.some(({ id }) => id === agent.id) ? [...options.team, agent] : options.team;
  const linked = document?.project;
  const projects = linked && customer?.id === document?.customer?.id && !options.projects.some(({ id }) => id === linked.id) ? [linked, ...options.projects] : options.projects;
  const draft = !document || document.status === "draft";

  return <Panel className="lead-form sales-editor"><form onSubmit={submit} className="form-stack">
    {document ? <input type="hidden" name="revision" value={document.revision} /> : <fieldset className="segmented-choice"><legend>{t("Document type")}</legend>
      {salesKinds.map((value) => <label key={value} className={kind === value ? "selected" : ""}>
        <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => chooseKind(value)} />{t(salesLabels[value])}</label>)}
    </fieldset>}
    {contract && customer?.id === startCustomer?.id && <p className="notice info">{t("For contract {number}: {title}", { number: contract.number, title: contract.title })}<input type="hidden" name="agreement" value={contract.id} /></p>}
    <div className="form-grid">
      <PartyPicker kind="contract" value={customer && { type: "customer", ...customer }} onChange={chooseCustomer} find={findCustomers} locked={Boolean(document?.paid_cents)} error={state.fields?.customer_account_id?.[0]} />
      <label className="field">{t("Project")}<select name="project" value={project} disabled={!customer} onChange={(event) => setProject(event.target.value)}>
        <option value="">{customer ? t("No project") : t("Choose the customer first")}</option>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{fieldError("project_id")}</label>
      <label className="field">{t("Title")}<input name="title" maxLength={180} required defaultValue={document?.title ?? (contract ? (contract.line ? `${contract.title}: ${contract.line.description}` : contract.title).slice(0, 180) : undefined)} placeholder={kind === "invoice" ? t("Kitchen remodel, final payment") : kind === "credit_note" ? t("Credit for delayed start") : t("Kitchen remodel estimate")} /></label>
      <label className="field">{t("Reference #")}<input name="reference" maxLength={100} defaultValue={document?.reference ?? ""} placeholder={t("Purchase order or claim number")} /></label>
      <label className="field">{kind === "estimate" ? t("Estimate date") : kind === "invoice" ? t("Invoice date") : t("Issue date")}<input type="date" name="issue_date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} /></label>
      {kind !== "credit_note" && <div className="field">
        <label htmlFor="due_date">{kind === "invoice" ? t("Due date") : t("Expiry date")}</label>
        <input id="due_date" type="date" name="due_date" value={dueDate} min={issueDate || undefined} onChange={(event) => setDueDate(event.target.value)} />
        <span className="chip-row" aria-label={t("Quick terms")}>{(kind === "invoice" ? [[t("Due on receipt"), 0], [t("Net 15"), 15], [t("Net 30"), 30]] as const : [15, 30, 60].map((days) => [t("{count} days", { count: days }), days] as const)).map(([label, days]) =>
          <button type="button" className="chip" key={label} onClick={() => setTerms(days)}>{t(label)}</button>)}</span>
        {fieldError("due_date")}
      </div>}
      <label className="field">{t("Sale agent")}<select name="sale_agent" defaultValue={agent?.id ?? ""}><option value="">{t("Nobody")}</option>{team.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>{fieldError("sale_agent_id")}</label>
      <label className="field">{t("Admin note")}<textarea name="admin_note" rows={2} maxLength={5000} defaultValue={document?.admin_note ?? ""} placeholder={t("Only staff can see this")} /></label>
    </div>
    <details className="sales-addresses" open={Boolean(document?.billing_address || document?.shipping_address)}><summary>{t("Bill to and ship to")}</summary>
      <div className="form-grid">
        <label className="field">{t("Bill to")}<textarea name="billing_address" rows={3} maxLength={500} defaultValue={document?.billing_address ?? ""} placeholder={t("Leave empty to use the customer's own address")} /></label>
        <label className="field">{t("Ship to")}<textarea name="shipping_address" rows={3} maxLength={500} defaultValue={document?.shipping_address ?? ""} placeholder={t("Leave empty to leave it off")} /></label>
      </div></details>
    <LineItemsEditor document={document} first={contract?.line} taxes={taxes} errors={state.fields}>{(total) => <>
        {kind !== "credit_note" && <ScheduleEditor document={document} total={total} error={state.fields?.schedule?.[0]} />}
        {kind === "invoice" && <label className="checkbox-row"><input type="checkbox" name="reminders_paused" defaultChecked={document?.reminders_paused} /> {t("Don't send overdue reminders for this invoice")}</label>}
        {kind === "invoice" && <fieldset className="recurring-box">
          <legend><Repeat size={15} aria-hidden="true" /> {t("Repeat this invoice")}</legend>
          <div className="form-grid">
            <label className="field">{t("How often")}<select name="recurrence" value={recurrence} onChange={(event) => setRecurrence(event.target.value)}>
              <option value="">{t("Doesn't repeat")}</option>{Object.entries(recurrenceLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
            {recurrence && <label className="field">{t("Stop after (optional)")}<input type="date" name="recurrence_ends_on" value={endsOn} min={issueDate || undefined} onChange={(event) => setEndsOn(event.target.value)} /></label>}
          </div>
          {recurrence && <small className="field-hint">{t("Once sent, a new draft is created on each date for you to review and send.")}</small>}
        </fieldset>}
    </>}</LineItemsEditor>
    <label className="field">{t("Customer-visible notes")}<textarea name="notes" rows={3} maxLength={3000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={t("Payment instructions or scope notes")} /></label>
    <label className="field">{t("Terms and conditions")}<textarea name="terms" rows={4} maxLength={20000} value={terms} onChange={(event) => setTermsText(event.target.value)} /></label>
    {document && !draft && <p className="notice info">{t("The customer already has this document. They see your changes on their link as soon as you save.")}</p>}
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : draft ? t("Save draft") : t("Save changes")}</Button>
      <Button name="then" value="send" disabled={pending}><Send size={16} aria-hidden="true" />{t("Save and send")}</Button></div>
  </form></Panel>;
}
