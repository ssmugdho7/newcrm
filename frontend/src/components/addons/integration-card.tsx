"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Copy, ExternalLink, KeyRound, ShieldCheck } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, Panel, buttonClass } from "@/components/ui";
import { disconnectIntegration, saveIntegration, testIntegration, type IntegrationState } from "@/lib/integration-actions";
import { extraLabels, integrationStatus, type Integration } from "@/lib/integrations";
import styles from "./addon-card.module.css";

function Message({ state }: { state: IntegrationState }) {
  if (!state.message) return null;
  return <p className={`notice ${state.ok ? "success" : "error"}`} role={state.ok ? "status" : "alert"}>{state.message}</p>;
}

function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="copy-link">
    <label className="field">{label}<input readOnly value={value} onFocus={(event) => event.currentTarget.select()} /></label>
    <Button type="button" size="compact" onClick={() => { void navigator.clipboard?.writeText(value).then(() => setCopied(true)); }}>
      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}{copied ? "Copied" : "Copy"}</Button>
  </div>;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });

/** What the latest daily check (or Test connection) found. */
function LastCheck({ check }: { check: NonNullable<Integration["last_check"]> }) {
  if (check.ok) return <p className={styles.help}>Checked {day(check.checked_at)}: working.</p>;
  return <p className="notice error" role="status">Not working since {day(check.failing_since ?? check.checked_at)}: {check.message} Check the keys below, or press Test connection after fixing them.</p>;
}

/** One outside service: what it gives, how to connect it step by step, a check, and disconnecting. */
export function IntegrationCard({ integration }: { integration: Integration }) {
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
        <h3 id={headingId}>{integration.name}</h3>
        <p>{integration.summary}</p>
        <span className={`pill ${status.tone} ${styles.status}`}>{status.label}</span>
      </div>
    </div>
    <div className={styles.gain}>
      <strong>What you get</strong>
      <ul>{integration.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
      <p><strong>Cost:</strong> {integration.cost}</p>
      <p><strong>If you disconnect:</strong> {integration.off}</p>
      {connected && integration.next && <p><strong>Next step:</strong> {integration.next}</p>}
    </div>
    {(connected || integration.saved_in_crm) && <div className={styles.actions}>
      {connected && integration.page && <Link className={buttonClass({ variant: "primary" })} href={integration.page.href}>{integration.page.label}<ArrowRight size={15} aria-hidden="true" /></Link>}
      {connected && integration.testable && <form action={runTest}><Button disabled={testing}><ShieldCheck size={16} aria-hidden="true" />{testing ? "Checking…" : "Test connection"}</Button></form>}
      {integration.saved_in_crm && <DeleteDialog quiet label="Disconnect" title={`Disconnect ${integration.name}?`}
        description={`The keys saved here are erased. ${integration.off} Keys in the server settings file, if any, still apply.`}
        action={disconnectIntegration.bind(null, integration.key)} submitLabel="Disconnect" confirmPassword />}
    </div>}
    {test.message ? <Message state={test} /> : connected && integration.last_check && <LastCheck check={integration.last_check} />}
    <details className={styles.settings} open={integration.status === "incomplete" || integration.last_check?.ok === false || Boolean(state.message)}>
      <summary>{connected ? "Change keys" : "Connect"}</summary>
      <ol className={styles.steps}>
        <li>Open the service in a new tab: <a href={integration.console.url} target="_blank" rel="noopener noreferrer">{integration.console.label}<ExternalLink size={14} aria-hidden="true" /></a></li>
        {Object.keys(integration.extra).length > 0 && <li>Give the service this address:
          {Object.entries(integration.extra).map(([name, value]) => <CopyValue key={name} label={extraLabels[name] ?? name} value={value} />)}</li>}
        <li>Copy each key below and press <strong>{integration.testable ? "Save and test" : "Save"}</strong>. {integration.testable ? "The CRM checks the keys with the service first and saves nothing if it turns them down. " : ""}Keys are stored encrypted and are never shown again.</li>
      </ol>
      {fromServer && <p className={styles.help}>This service uses keys from the server settings file. To manage it here instead, type in all of its keys.</p>}
      <form action={save} key={state.stamp} className={`form-stack ${styles.fields}`}>
        {integration.fields.map((field) => {
          const id = `${integration.key}-${field.key}`;
          const hint = field.secret && field.set ? (field.source === "server" ? "Set in the server settings file. Type a new one to replace it here." : "Saved. Leave blank to keep it, or type a new one.") : null;
          return <div className="field" key={field.key}>
            <label htmlFor={id}>{field.label}{!field.required && <span className="muted"> (optional)</span>}</label>
            {field.type === "select" ? <select id={id} name={field.key} defaultValue={field.value ?? Object.keys(field.options ?? {})[0]}>
              {Object.entries(field.options ?? {}).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              : <input id={id} name={field.key} type={field.secret ? "password" : field.type === "tel" ? "tel" : "text"} defaultValue={field.secret ? "" : field.value ?? ""}
                placeholder={hint ? "••••••••" : undefined} autoComplete="off" spellCheck={false} maxLength={500}
                aria-invalid={Boolean(error(field.key))} aria-describedby={`${id}-help`} />}
            <small id={`${id}-help`} className="muted">{hint ? `${hint} ` : field.source === "server" ? "Set in the server settings file. " : ""}{field.help}</small>
            {error(field.key) && <small className="field-error">{error(field.key)}</small>}
          </div>;
        })}
        <div className="field">
          <label htmlFor={`${integration.key}-current_password`}>Your CRM password</label>
          <input id={`${integration.key}-current_password`} name="current_password" type="password" required autoComplete="current-password" maxLength={255}
            aria-invalid={Boolean(error("current_password"))} aria-describedby={`${integration.key}-current_password-help`} />
          <small id={`${integration.key}-current_password-help`} className="muted">Asked every time keys are saved or removed, so nobody can change them from a computer left signed in.</small>
          {error("current_password") && <small className="field-error">{error("current_password")}</small>}
        </div>
        <Message state={state} />
        <div><Button variant="primary" disabled={saving}><ShieldCheck size={16} aria-hidden="true" />{saving ? "Saving and checking…" : integration.testable ? "Save and test" : "Save"}</Button></div>
      </form>
      {integration.updated_at && <p className={styles.help}>Last changed{integration.updated_by ? ` by ${integration.updated_by}` : ""} on {day(integration.updated_at)}.</p>}
    </details>
  </Panel>;
}
