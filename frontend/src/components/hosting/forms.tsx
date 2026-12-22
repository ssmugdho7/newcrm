"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { changeMailboxPassword, connectHosting, createForwarder, createMailbox, updateMailboxQuota } from "@/lib/hosting-actions";
import type { HostingActionState, HostingDomain } from "@/lib/hosting-types";
import { useT } from "@/components/i18n-provider";

type HostingAction = (state: HostingActionState, data: FormData) => Promise<HostingActionState>;

function ManagedForm({ action, label, success, children }: { action: HostingAction; label: string; success: string; children: ReactNode }) {
  const t = useT();
  const [state, submit, pending] = useActionState(action, {});

  return <form className="form-stack" action={submit}>
    {children}
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {state.saved && <p className="notice success" role="status">{success}</p>}
    <div><Button type="submit" variant="primary" disabled={pending}>{pending ? t("Saving…") : label}</Button></div>
  </form>;
}

function MailboxName() {
  const t = useT();
  return <label className="field">{t("Mailbox name")}
    <input name="mailbox" type="text" maxLength={64} autoComplete="off" placeholder={t("office")} pattern="[a-zA-Z0-9_+\.\-]+" required />
  </label>;
}

function MailboxPassword() {
  const t = useT();
  return <label className="field">{t("Mailbox password")}
    <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
    <small>{t("Use at least 12 characters.")}</small>
  </label>;
}

function Quota({ initial }: { initial: number }) {
  const t = useT();
  return <label className="field">{t("Storage limit (MB)")}
    <input name="quota_mb" type="number" min={0} max={1048576} step={1} defaultValue={initial} required />
    <small>{t("Use 0 for no mailbox limit, subject to the hosting plan.")}</small>
  </label>;
}

export function HostingConnectionForm({ username }: { username: string | null }) {
  const t = useT();
  return <ManagedForm action={connectHosting} label={username ? t("Update connection") : t("Connect cPanel")} success={t("cPanel connection verified and saved.")}>
    <label className="field">{t("cPanel username")}
      <input name="username" type="text" autoComplete="off" maxLength={32} defaultValue={username ?? ""} required />
    </label>
    <label className="field">{t("cPanel API token")}
      <input name="token" type="password" autoComplete="new-password" maxLength={255} required />
    </label>
  </ManagedForm>;
}

export function MailboxCreateForm({ domains }: { domains: HostingDomain[] }) {
  const t = useT();
  return <ManagedForm action={createMailbox} label={t("Create mailbox")} success={t("Mailbox created on cPanel.")}>
    <div className="form-grid"><MailboxName />
      <label className="field">{t("Mail domain")}
        <select name="domain" required>{domains.map(({ name }) => <option key={name} value={name}>{name}</option>)}</select>
      </label>
    </div>
    <div className="form-grid"><MailboxPassword /><Quota initial={250} /></div>
  </ManagedForm>;
}

export function MailboxEditForms({ address, quota }: { address: string; quota: number | null }) {
  const t = useT();
  return <div className="form-grid">
    <ManagedForm action={changeMailboxPassword.bind(null, address)} label={t("Change password")} success={t("Mailbox password updated.")}>
      <MailboxPassword />
    </ManagedForm>
    <ManagedForm action={updateMailboxQuota.bind(null, address)} label={t("Update storage limit")} success={t("Mailbox storage limit updated.")}>
      <Quota initial={quota ?? 0} />
    </ManagedForm>
  </div>;
}

export function ForwarderCreateForm({ domain }: { domain: string }) {
  const t = useT();
  return <ManagedForm action={createForwarder} label={t("Add forwarder")} success={t("Forwarder created on cPanel.")}>
    <input name="domain" type="hidden" value={domain} />
    <div className="form-grid"><MailboxName />
      <label className="field">{t("Destination email")}
        <input name="destination" type="email" maxLength={254} placeholder="inbox@example.com" required />
      </label>
    </div>
  </ManagedForm>;
}
