"use client";

import { useActionState } from "react";
import { Plug, ShieldCheck } from "lucide-react";
import { setupAddon, testAddonConnection } from "@/lib/addons-actions";
import type { Addon } from "@/lib/addons";
import { Button } from "@/components/ui";
import styles from "./addon-card.module.css";

export function ProviderSetup({ addon }: { addon: Addon }) {
  const [state, action, pending] = useActionState(setupAddon.bind(null, addon.key), {});
  const [test, testAction, testing] = useActionState(testAddonConnection.bind(null, addon.key), {});
  const provider = addon.provider;
  if (!provider) return null;

  return <div className={styles.provider}>
    {provider.origin ? <p className={styles.host}>Server <strong>{provider.origin}</strong></p>
      : <p className="notice warning">Set the approved cPanel server in the Laravel environment before installing.</p>}
    <details className={styles.settings}>
      <summary>{addon.installed && provider.configured ? "Update credentials" : "Enter cPanel credentials"}</summary>
      <p className={styles.help}>Create a token in cPanel under <strong>Security → Manage API Tokens</strong>. The CRM verifies the connection before enabling the tools.</p>
      <form action={action} className={`form-stack ${styles.fields}`}>
        <label className="field">cPanel username<input name="username" defaultValue={provider.username ?? ""} required maxLength={32} autoComplete="off" /></label>
        <label className="field">cPanel API token<input type="password" name="token" required maxLength={255} autoComplete="off" /></label>
        <Button variant="primary" disabled={pending || !provider.origin}><Plug size={16} />
          {pending ? "Verifying…" : addon.installed ? "Verify and save" : "Verify and install"}
        </Button>
      </form>
      {state.message && <p className="notice error" role="alert">{state.message}</p>}
      {state.saved && <p className="notice success" role="status">Connection verified and module installed.</p>}
    </details>
    {addon.installed && provider.configured && <form action={testAction} className={styles.actions}>
      <Button disabled={testing}><ShieldCheck size={16} />{testing ? "Testing…" : "Test connection"}</Button>
      {test.message && <p className="field-error" role="alert">{test.message}</p>}
      {test.saved && <p role="status">Connection verified.</p>}
    </form>}
  </div>;
}
