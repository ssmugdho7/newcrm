"use client";
import { useActionState, useState } from "react";
import Link from "@/platform/link";
import { ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Button, IconButton, buttonClass } from "./ui";
import { cancelTwoFactor, signIn, verifyTwoFactor, type SignInState } from "@/lib/actions";
import type { Area } from "@/lib/crm";

export function SignInForm({ area, google = false, twoStep = false }: { area: Area; google?: boolean; twoStep?: boolean }) {
  const [state, action, pending] = useActionState(signIn.bind(null, area), twoStep ? { twoFactor: true } : {});
  const [restarted, setRestarted] = useState<SignInState | null>(null);
  const [visible, setVisible] = useState(false);
  const [email, setEmail] = useState("");
  const [remember, setRemember] = useState(false);
  if (state.twoFactor && restarted !== state) return <TwoFactorForm onRestart={() => { void cancelTwoFactor(); setRestarted(state); }} />;
  return <form action={action} className="form-stack">
    <label className="field">Email address<input name="email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" autoFocus /></label>
    <div className="field">
      <label htmlFor="password">Password</label>
      <div className="password-field">
        <input id="password" name="password" type={visible ? "text" : "password"} required autoComplete="current-password" maxLength={255} placeholder="Enter your password" />
        <IconButton type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</IconButton>
      </div>
    </div>
    <div className="sign-in-options">
      <label className="checkbox-row"><input type="checkbox" name="remember" checked={remember} onChange={(event) => setRemember(event.target.checked)} /> Keep me signed in for 30 days</label>
      <Link href={area === "staff" ? "/admin/forgot-password" : "/forgot-password"}>Forgot password?</Link>
    </div>
    {state.message && !state.twoFactor && <p className="notice error" role="alert">{state.message}</p>}
    <Button type="submit" variant="primary" className="sign-in-button" disabled={pending} aria-busy={pending}>
      {pending ? <><span className="spinner" aria-hidden="true" />Signing in…</> : <>Sign in<ArrowRight size={17} aria-hidden="true" /></>}
    </Button>
    {google && <a className={buttonClass({ className: "sign-in-button google-button" })} href={`/auth/google/start?area=${area}${remember ? "&remember=1" : ""}`}><GoogleMark />Continue with Google</a>}
  </form>;
}

function GoogleMark() {
  return <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
    <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
  </svg>;
}

function TwoFactorForm({ onRestart }: { onRestart: () => void }) {
  const [state, action, pending] = useActionState(verifyTwoFactor, { twoFactor: true });
  const [useRecovery, setUseRecovery] = useState(false);
  const expired = !state.twoFactor;
  return <form action={action} className="form-stack two-factor-step">
    <p className="two-factor-intro"><ShieldCheck size={20} aria-hidden="true" />{useRecovery ? "Enter one of the recovery codes you saved when you turned on two-step sign-in. Each code works once." : "Open your authenticator app and enter the 6-digit code for Smart Choice CRM."}</p>
    {useRecovery
      ? <label className="field">Recovery code<input key="recovery" name="recovery_code" required autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={40} placeholder="xxxxx-xxxxx" autoFocus /></label>
      : <label className="field">Authentication code<input key="code" name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="123 456" autoFocus /></label>}
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    {expired
      ? <Button type="button" variant="primary" className="sign-in-button" onClick={onRestart}>Sign in again</Button>
      : <Button type="submit" variant="primary" className="sign-in-button" disabled={pending} aria-busy={pending}>
        {pending ? <><span className="spinner" aria-hidden="true" />Checking…</> : <>Verify and sign in<ArrowRight size={17} aria-hidden="true" /></>}
      </Button>}
    <div className="sign-in-options">
      <button type="button" className="link-button" onClick={() => setUseRecovery(!useRecovery)}>{useRecovery ? "Use the app code instead" : "Use a recovery code"}</button>
      <button type="button" className="link-button" onClick={onRestart}>Start over</button>
    </div>
  </form>;
}
