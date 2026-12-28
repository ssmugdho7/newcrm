"use client";

import { useActionState, useState } from "react";
import Link from "@/platform/link";
import { ArrowRight, Check, Copy, ExternalLink, KeyRound, ShieldCheck } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, Panel, buttonClass } from "@/components/ui";
import { disconnectIntegration, saveIntegration, testIntegration, type IntegrationState } from "@/lib/integration-actions";
import { extraLabels, integrationStatus, type Integration } from "@/lib/integrations";
import styles from "./addon-card.module.css";
import { useT } from "@/components/i18n-provider";
import { intlLocale, type T } from "@/lib/i18n";

function Message({ state }: { state: IntegrationState }) {
  const t = useT();
  if (!state.message) return null;
  return <p className={`notice ${state.ok ? "success" : "error"}`} role={state.ok ? "status" : "alert"}>{t(state.message)}</p>;
}

export function CopyValue({ label, value }: { label: string; value: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return <div className="copy-link">
    <label className="field">{label}<input readOnly value={value} onFocus={(event) => event.currentTarget.select()} /></label>
    <Button type="button" size="compact" onClick={() => { void navigator.clipboard?.writeText(value).then(() => setCopied(true)); }}>
      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}{copied ? t("Copied") : t("Copy")}</Button>
  </div>;
}

const day = (iso: string, t: T) => new Date(iso).toLocaleDateString(intlLocale(t.locale), { dateStyle: "medium" });

/** What the latest daily check (or Test connection) found. */
function LastCheck({ check }: { check: NonNullable<Integration["last_check"]> }) {
  const t = useT();
  if (check.ok) return <p className={styles.help}>{t("Checked {date}: working.", { date: day(check.checked_at, t) })}</p>;
  return <p className="notice error" role="status">{t("Not working since {date}: {message} Check the keys below, or press Test connection after fixing them.", { date: day(check.failing_since ?? check.checked_at, t), message: t(check.message) })}</p>;
}

/** One outside service: what it gives, how to connect it step by step, a check, and disconnecting. */
export function IntegrationCard({ integration }: { integration: Integration }) {
  const t = useT();
  const [state, save, saving] = useActionState<IntegrationState, FormData>(saveIntegration.bind(null, integration.key, integration.fields.map((field) => field.key)), {});
  const [test, runTest, testing] = useActionState<IntegrationState, FormData>(async () => testIntegration(integration.key), {});
  const status = integrationStatus[integration.status];
  const connected = integration.status === "connected";
  const error = (name: string) => state.fields?.[name]?.[0];
  const headingId = `${integration.key}-heading`;
  const fromServer = !integration.saved_in_crm && integration.fields.some((field) => field.source === "server");

  return <Panel className={styles.card} aria-labelledby={headingId}>
    <div className={styles.cardSummary}>
      <span className={`metric-icon ${connected ? "green" : "blue"}`} aria-hidden="true"><KeyRound size={19} /></span>
      <div>
        <h3 id={headingId}>{t(integration.name)}</h3>
        <p>{t(integration.summary)}</p>
        <span className={`pill ${status.tone} ${styles.status}`}>{t(status.label)}</span>
      </div>
    </div>
    <div className={styles.gain}>
      <strong>{t("What you get")}</strong>
      <ul>{integration.benefits.map((benefit) => <li key={benefit}>{t(benefit)}</li>)}</ul>
      <p><strong>{t("Cost:")}</strong> {t(integration.cost)}</p>
      <p><strong>{t("If you disconnect:")}</strong> {t(integration.off)}</p>
      {connected && integration.next && <p><strong>{t("Next step:")}</strong> {t(integration.next)}</p>}
    </div>
    {(connected || integration.saved_in_crm) && <div className={styles.actions}>
      {connected && integration.page && <Link className={buttonClass({ variant: "primary" })} href={integration.page.href}>{t(integration.page.label)}<ArrowRight size={15} aria-hidden="true" /></Link>}
      {connected && <form action={runTest}><Button disabled={testing}><ShieldCheck size={16} aria-hidden="true" />{testing ? t("Checking…") : t("Test connection")}</Button></form>}
      {integration.saved_in_crm && <DeleteDialog quiet label={t("Disconnect")} title={t("Disconnect {name}?", { name: t(integration.name) })}
        description={t("The keys saved here are erased. {off} Keys in the server settings file, if any, still apply.", { off: t(integration.off) })}
        action={disconnectIntegration.bind(null, integration.key)} submitLabel={t("Disconnect")} confirmPassword />}
    </div>}
    {test.message ? <Message state={test} /> : connected && integration.last_check && <LastCheck check={integration.last_check} />}
    <details className={styles.settings} open={integration.status === "incomplete" || integration.last_check?.ok === false || Boolean(state.message)}>
      <summary>{connected ? t("Change keys") : t("Connect")}</summary>
      <ol className={styles.steps}>
        <li>{t("Open the service in a new tab:")} <a href={integration.console.url} target="_blank" rel="noopener noreferrer">{t(integration.console.label)}<ExternalLink size={14} aria-hidden="true" /></a></li>
        {Object.keys(integration.extra).length > 0 && <li>{t("Give the service this address:")}
          {Object.entries(integration.extra).map(([name, value]) => <CopyValue key={name} label={t(extraLabels[name] ?? name)} value={value} />)}</li>}
        <li>{t("Copy each key below and press")} <strong>{t("Save and test")}</strong>{t(". The CRM checks the keys with the service first and saves nothing if it turns them down. Keys are stored encrypted and are never shown again.")}</li>
      </ol>
      {fromServer && <p className={styles.help}>{t("This service uses keys from the server settings file. To manage it here instead, type in all of its keys.")}</p>}
      <form action={save} key={state.stamp} className={`form-stack ${styles.fields}`}>
        {integration.fields.map((field) => {
          const id = `${integration.key}-${field.key}`;
          const hint = field.secret && field.set ? (field.source === "server" ? t("Set in the server settings file. Type a new one to replace it here.") : t("Saved. Leave blank to keep it, or type a new one.")) : null;
          return <div className="field" key={field.key}>
            <label htmlFor={id}>{t(field.label)}{!field.required && <span className="muted"> {t("(optional)")}</span>}</label>
            {field.type === "select" ? <select id={id} name={field.key} defaultValue={field.value ?? Object.keys(field.options ?? {})[0]}>
              {Object.entries(field.options ?? {}).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select>
              : <input id={id} name={field.key} type={field.secret ? "password" : field.type === "tel" ? "tel" : "text"} defaultValue={field.secret ? "" : field.value ?? ""}
                placeholder={hint ? "••••••••" : undefined} autoComplete="off" spellCheck={false} maxLength={500}
                aria-invalid={Boolean(error(field.key))} aria-describedby={`${id}-help`} />}
            <small id={`${id}-help`} className="muted">{hint ? `${hint} ` : field.source === "server" ? `${t("Set in the server settings file.")} ` : ""}{t(field.help)}</small>
            {error(field.key) && <small className="field-error">{t(error(field.key))}</small>}
          </div>;
        })}
        <div className="field">
          <label htmlFor={`${integration.key}-current_password`}>{t("Your CRM password")}</label>
          <input id={`${integration.key}-current_password`} name="current_password" type="password" required autoComplete="current-password" maxLength={255}
            aria-invalid={Boolean(error("current_password"))} aria-describedby={`${integration.key}-current_password-help`} />
          <small id={`${integration.key}-current_password-help`} className="muted">{t("Asked every time keys are saved or removed, so nobody can change them from a computer left signed in.")}</small>
          {error("current_password") && <small className="field-error">{t(error("current_password"))}</small>}
        </div>
        <Message state={state} />
        <div><Button variant="primary" disabled={saving}><ShieldCheck size={16} aria-hidden="true" />{saving ? t("Saving and checking…") : t("Save and test")}</Button></div>
      </form>
      {integration.updated_at && <p className={styles.help}>{integration.updated_by ? t("Last changed by {updated_by} on {date}.", { updated_by: integration.updated_by, date: day(integration.updated_at, t) }) : t("Last changed on {date}.", { date: day(integration.updated_at, t) })}</p>}
    </details>
  </Panel>;
}
