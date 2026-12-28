"use client";

import { useActionState, useState, type ChangeEvent } from "react";
import Link from "@/platform/link";
import { Bell, Blocks, ExternalLink, Plus, Save, Server } from "lucide-react";
import { installAddon, saveAddonSettings, uninstallAddon } from "@/lib/addons-actions";
import type { Addon } from "@/lib/addons";
import { moduleCopy } from "@/lib/integrations";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, Panel, buttonClass } from "@/components/ui";
import { ProviderSetup } from "./provider-setup";
import styles from "./addon-card.module.css";
import { useT } from "@/components/i18n-provider";

function AddonSettings({ addon }: { addon: Addon }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveAddonSettings.bind(null, addon.key), {});
  const [values, setValues] = useState(addon.settings);

  return <details className={styles.settings}>
    <summary>{t("Configure {name}", { name: t(addon.name) })}</summary>
    <form action={action} className={`form-stack ${styles.fields}`}>
      {addon.fields.map((field) => {
        const errors = state.fields?.[`settings.${field.key}`] ?? [];
        const id = `${addon.key}-${field.key}`;
        const props = {
          id,
          name: field.key,
          required: field.required,
          value: values[field.key] ?? "",
          onChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
            const value = event.target.value;
            setValues((previous) => ({ ...previous, [field.key]: value }));
          },
          "aria-invalid": errors.length > 0,
          "aria-describedby": errors.length ? `${id}-error` : undefined,
        };
        return <div className="field" key={field.key}>
          <label htmlFor={id}>{t(field.label)}{field.required && <span className="required"> {t("(required)")}</span>}</label>
          {field.type === "textarea" ? <textarea {...props} maxLength={field.max_length} rows={3} />
            : field.type === "select" ? <select {...props}>
              {Object.entries(field.options ?? {}).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
              : <input {...props} type={field.type} maxLength={field.max_length} placeholder={field.type === "url" ? t("https://example.com/guide") : undefined} />}
          {errors.length > 0 && <span className="field-error" id={`${id}-error`}>{t(errors[0])}</span>}
        </div>;
      })}
      {state.message && <p className="notice error" role="alert">{t(state.fields?.settings?.[0] ?? state.message)}</p>}
      {state.saved && <p className="notice success" role="status">{t("Settings saved.")}</p>}
      <div><Button type="submit" variant="primary" disabled={pending}><Save size={16} /> {pending ? t("Saving…") : t("Save settings")}</Button></div>
    </form>
  </details>;
}

function InstallAddon({ addon }: { addon: Addon }) {
  const t = useT();
  const [state, action, pending] = useActionState(installAddon.bind(null, addon.key), {});

  return <form action={action}>
    <Button type="submit" variant="primary" disabled={pending} aria-label={t("Install {name}", { name: t(addon.name) })}>
      <Plus size={16} /> {pending ? t("Installing…") : addon.provider?.configured ? t("Verify saved connection and install") : t("Install")}
    </Button>
    {state.message && <p className="field-error" role="alert">{t(state.message)}</p>}
  </form>;
}

export function AddonCard({ addon }: { addon: Addon }) {
  const t = useT();
  const Icon = addon.provider ? Server : addon.key === "workspace-notice" ? Bell : Blocks;
  const ready = !addon.provider || addon.provider.configured;
  const status = addon.installed ? ready ? t("Installed") : t("Needs setup") : t("Not installed");
  const copy = moduleCopy[addon.key];

  return <Panel className={styles.card} aria-labelledby={`${addon.key}-heading`}>
    <div className={styles.cardSummary}>
      <span className="metric-icon blue" aria-hidden="true"><Icon size={19} /></span>
      <div>
        <h3 id={`${addon.key}-heading`}>{t(addon.name)}</h3>
        <p>{t(addon.description)}</p>
        <span className={`pill ${addon.installed ? ready ? "pill-won" : "pill-qualified" : ""} ${styles.status}`}>{status}</span>
      </div>
    </div>
    {copy && <div className={styles.gain}>
      <strong>{t("What you get")}</strong>
      <ul>{copy.gain.map((line) => <li key={line}>{t(line)}</li>)}</ul>
      <p><strong>{t("If you uninstall:")}</strong> {t(copy.off)}</p>
    </div>}
    {addon.requires.length > 0 && <div className={styles.dependencies}>
      <strong>{t("Required modules")}</strong>
      <ul>{addon.requires.map((dependency) => <li key={dependency.key}>{t(dependency.name)} · {dependency.installed ? t("Installed") : t("Installs automatically")}</li>)}</ul>
    </div>}
    {addon.used_by.length > 0 && <p className={styles.dependencies}>{t("Needed by {used_by}, so it can't be uninstalled on its own.", { used_by: addon.used_by.map((name) => t(name)).join(", ") })}</p>}
    <div className={styles.actions}>
      {addon.installed ? <>
        {addon.href && ready && <Link className={buttonClass()} href={addon.href}>{t("Open page")} <ExternalLink size={15} /></Link>}
        {addon.used_by.length === 0 && <DeleteDialog label={t("Uninstall {name}", { name: t(addon.name) })} title={t("Uninstall {name}?", { name: t(addon.name) })}
          description={t(copy?.off ?? "The add-on will be removed from the workspace. Its saved settings will be available when you reinstall it.")}
          action={uninstallAddon.bind(null, addon.key)} submitLabel={t("Uninstall")} quiet />}
      </> : !addon.dependency_only && ready && <InstallAddon addon={addon} />}
    </div>
    {addon.provider && <ProviderSetup addon={addon} />}
    {addon.installed && addon.fields.length > 0 && <AddonSettings addon={addon} />}
  </Panel>;
}
