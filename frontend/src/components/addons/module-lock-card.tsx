"use client";

import { useActionState } from "react";
import { Lock, LockOpen, MessageCircle, Mic } from "lucide-react";
import { lockModule, unlockModule } from "@/lib/addons-actions";
import type { ModuleLock } from "@/lib/addons";
import { Button, Panel } from "@/components/ui";
import { useT } from "@/components/i18n-provider";
import styles from "./addon-card.module.css";

const about = {
  assistant: { name: "Help chat", text: "A button on every staff page that answers questions about how the CRM works.", icon: MessageCircle },
  voice: { name: "Voice commands", text: "Speak to open pages, look things up, and add or change records, in English or Spanish.", icon: Mic },
};

/** A module behind a code. Only the administrator who holds the code sees the box and the buttons; Laravel enforces it. */
export function ModuleLockCard({ module, mayChange }: { module: ModuleLock; mayChange: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState((module.open ? lockModule : unlockModule).bind(null, module.key), {});
  const { name, text, icon: Icon } = about[module.key];
  const id = `module-${module.key}`;

  return <Panel className={styles.card} aria-labelledby={`${id}-heading`}>
    <div className={styles.cardSummary}>
      <span className="metric-icon blue" aria-hidden="true"><Icon size={19} /></span>
      <div>
        <h3 id={`${id}-heading`}>{t(name)}</h3>
        <p>{t(text)}</p>
        <span className={`pill ${module.open ? "pill-won" : ""} ${styles.status}`}>{module.open ? t("Unlocked") : t("Locked")}</span>
      </div>
    </div>
    {mayChange && <form action={action} className={`form-stack ${styles.fields}`}>
      {!module.open && <div className="field">
        <label htmlFor={`${id}-code`}>{t("Code")}</label>
        <input id={`${id}-code`} name="code" type="password" autoComplete="off" autoCapitalize="none" required maxLength={100}
          aria-invalid={Boolean(state.message)} aria-describedby={state.message ? `${id}-error` : undefined} />
      </div>}
      {state.message && <p className="field-error" role="alert" id={`${id}-error`}>{t(state.message)}</p>}
      <div>{module.open
        ? <Button type="submit" disabled={pending} aria-label={t("Lock {name}", { name: t(name) })}><Lock size={16} /> {t("Lock")}</Button>
        : <Button type="submit" variant="primary" disabled={pending} aria-label={t("Unlock {name}", { name: t(name) })}><LockOpen size={16} /> {pending ? t("Checking…") : t("Unlock")}</Button>}</div>
    </form>}
  </Panel>;
}
