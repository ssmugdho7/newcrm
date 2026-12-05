"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Button, IconButton } from "./ui";
import { cancelTwoFactor, signIn, verifyTwoFactor, type SignInState } from "@/lib/actions";
import type { Area } from "@/lib/crm";

export function SignInForm({ area }: { area: Area }) {
  const [state, action, pending] = useActionState(signIn.bind(null, area), {});
  const [restarted, setRestarted] = useState<SignInState | null>(null);
  const [visible, setVisible] = useState(false);
  const [email, setEmail] = useState("");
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
      <label className="checkbox-row"><input type="checkbox" name="remember" /> Keep me signed in for 30 days</label>
      <Link href={area === "staff" ? "/admin/forgot-password" : "/forgot-password"}>Forgot password?</Link>
    </div>
    {state.message && !state.twoFactor && <p className="notice error" role="alert">{state.message}</p>}
    <Button type="submit" variant="primary" className="sign-in-button" disabled={pending} aria-busy={pending}>
      {pending ? <><span className="spinner" aria-hidden="true" />Signing in…</> : <>Sign in<ArrowRight size={17} aria-hidden="true" /></>}
    </Button>
  </form>;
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
