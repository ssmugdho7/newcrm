"use client";
import { useT } from "@/components/i18n-provider";
import { useActionState, useId, useState } from "react";
import Link from "@/platform/link";
import { ArrowLeft, ArrowRight, Eye, EyeOff, MailCheck } from "lucide-react";
import { Button, IconButton } from "../ui";
import { requestPasswordReset, resetPassword, type AccountState } from "@/lib/account-actions";
import type { Area } from "@/lib/crm";

const signInHref = (area: Area) => area === "staff" ? "/admin/sign-in" : "/sign-in";

export function FieldError({ state, name, id = name }: { state: AccountState; name: string; id?: string }) {
  const t = useT();
  const message = state.fields?.[name]?.[0];
  return message ? <small className="field-error" id={`${id}-error`}>{t(message)}</small> : null;
}

export function PasswordInput({ name, label, autoComplete, state, hint }: { name: string; label: string; autoComplete: string; state: AccountState; hint?: string }) {
  const [visible, setVisible] = useState(false);
  const t = useT();
  // Two password boxes with one name can be on a page, so the label needs an id of its own.
  const id = `${name}-${useId()}`;
  const invalid = Boolean(state.fields?.[name]);
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <div className="password-field">
      <input id={id} name={name} type={visible ? "text" : "password"} required autoComplete={autoComplete} maxLength={255}
        minLength={autoComplete === "new-password" ? 12 : undefined} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : hint ? `${id}-hint` : undefined} />
      <IconButton type="button" onClick={() => setVisible(!visible)} aria-label={visible ? t("Hide password") : t("Show password")}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</IconButton>
    </div>
    {hint && !invalid && <small className="field-hint" id={`${id}-hint`}>{hint}</small>}
    <FieldError state={state} name={name} id={id} />
  </div>;
}

export function ForgotPasswordForm({ area }: { area: Area }) {
  const [state, action, pending] = useActionState(requestPasswordReset.bind(null, area), {});
  if (state.saved) return <div className="auth-sent">
    <span className="metric-icon green"><MailCheck size={20} aria-hidden="true" /></span>
    <p role="status">{state.message}</p>
    <p className="muted">The link works once and expires in 60 minutes.</p>
    <Link className="back-link" href={signInHref(area)}><ArrowLeft size={15} aria-hidden="true" />Back to sign in</Link>
  </div>;
  return <form action={action} className="form-stack">
    <label className="field">Email address<input name="email" type="email" autoComplete="username" required maxLength={254} placeholder="you@company.com" autoFocus /></label>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <Button type="submit" variant="primary" className="sign-in-button" disabled={pending} aria-busy={pending}>
      {pending ? <><span className="spinner" aria-hidden="true" />Sending…</> : <>Send reset link<ArrowRight size={17} aria-hidden="true" /></>}
    </Button>
    <Link className="back-link" href={signInHref(area)}><ArrowLeft size={15} aria-hidden="true" />Back to sign in</Link>
  </form>;
}

export function ResetPasswordForm({ area, token, email }: { area: Area; token: string; email: string }) {
  const [state, action, pending] = useActionState(resetPassword.bind(null, area), {});
  return <form action={action} className="form-stack">
    <input type="hidden" name="token" value={token} />
    <label className="field">Email address<input name="email" type="email" autoComplete="username" required readOnly value={email} /></label>
    <PasswordInput name="password" label="New password" autoComplete="new-password" state={state} hint="At least 12 characters, with letters and numbers." />
    <PasswordInput name="password_confirmation" label="Confirm new password" autoComplete="new-password" state={state} />
    {state.message && <p className="notice error" role="alert">{state.message} {state.message.includes("expired") && <Link href={area === "staff" ? "/admin/forgot-password" : "/forgot-password"}>Request a new link</Link>}</p>}
    <Button type="submit" variant="primary" className="sign-in-button" disabled={pending} aria-busy={pending}>
      {pending ? <><span className="spinner" aria-hidden="true" />Saving…</> : <>Set new password<ArrowRight size={17} aria-hidden="true" /></>}
    </Button>
  </form>;
}
