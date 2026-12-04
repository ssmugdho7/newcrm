"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { changeMailboxPassword, connectHosting, createForwarder, createMailbox, updateMailboxQuota } from "@/lib/hosting-actions";
import type { HostingActionState, HostingDomain } from "@/lib/hosting-types";

type HostingAction = (state: HostingActionState, data: FormData) => Promise<HostingActionState>;

function ManagedForm({ action, label, success, children }: { action: HostingAction; label: string; success: string; children: ReactNode }) {
  const [state, submit, pending] = useActionState(action, {});

  return <form className="form-stack" action={submit}>
    {children}
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    {state.saved && <p className="notice success" role="status">{success}</p>}
    <div><Button type="submit" variant="primary" disabled={pending}>{pending ? "Saving…" : label}</Button></div>
  </form>;
}

function MailboxName() {
  return <label className="field">Mailbox name
    <input name="mailbox" type="text" maxLength={64} autoComplete="off" placeholder="office" pattern="[a-zA-Z0-9_+\.\-]+" required />
  </label>;
}

function MailboxPassword() {
  return <label className="field">Mailbox password
    <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
    <small>Use at least 12 characters.</small>
  </label>;
}

function Quota({ initial }: { initial: number }) {
  return <label className="field">Storage limit (MB)
    <input name="quota_mb" type="number" min={0} max={1048576} step={1} defaultValue={initial} required />
    <small>Use 0 for no mailbox limit, subject to the hosting plan.</small>
  </label>;
}

export function HostingConnectionForm({ username }: { username: string | null }) {
  return <ManagedForm action={connectHosting} label={username ? "Update connection" : "Connect cPanel"} success="cPanel connection verified and saved.">
    <label className="field">cPanel username
      <input name="username" type="text" autoComplete="off" maxLength={32} defaultValue={username ?? ""} required />
    </label>
    <label className="field">cPanel API token
      <input name="token" type="password" autoComplete="new-password" maxLength={255} required />
    </label>
  </ManagedForm>;
}

export function MailboxCreateForm({ domains }: { domains: HostingDomain[] }) {
  return <ManagedForm action={createMailbox} label="Create mailbox" success="Mailbox created on cPanel.">
    <div className="form-grid"><MailboxName />
      <label className="field">Mail domain
        <select name="domain" required>{domains.map(({ name }) => <option key={name} value={name}>{name}</option>)}</select>
      </label>
    </div>
    <div className="form-grid"><MailboxPassword /><Quota initial={250} /></div>
  </ManagedForm>;
}

export function MailboxEditForms({ address, quota }: { address: string; quota: number | null }) {
  return <div className="form-grid">
    <ManagedForm action={changeMailboxPassword.bind(null, address)} label="Change password" success="Mailbox password updated.">
      <MailboxPassword />
    </ManagedForm>
    <ManagedForm action={updateMailboxQuota.bind(null, address)} label="Update storage limit" success="Mailbox storage limit updated.">
      <Quota initial={quota ?? 0} />
    </ManagedForm>
  </div>;
}

export function ForwarderCreateForm({ domain }: { domain: string }) {
  return <ManagedForm action={createForwarder} label="Add forwarder" success="Forwarder created on cPanel.">
    <input name="domain" type="hidden" value={domain} />
    <div className="form-grid"><MailboxName />
      <label className="field">Destination email
        <input name="destination" type="email" maxLength={254} placeholder="inbox@example.com" required />
      </label>
    </div>
  </ManagedForm>;
}
