"use client";
import { useActionState, useEffect, useState } from "react";
import { Copy, ShieldCheck } from "lucide-react";
import { Button } from "../ui";
import { PasswordInput } from "./password-forms";
import { confirmTwoFactor, disableTwoFactor, newRecoveryCodes, startTwoFactor, type TwoFactorState } from "@/lib/account-actions";

function RecoveryCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  return <div className="recovery-codes">
    <p><strong>Save these recovery codes</strong> in a password manager or print them. Each one signs you in once if you lose your phone. They won&apos;t be shown again.</p>
    <ol>{codes.map((code) => <li key={code}><code>{code}</code></li>)}</ol>
    <Button type="button" onClick={() => { void navigator.clipboard?.writeText(codes.join("\n")).then(() => setCopied(true)); }}><Copy size={16} aria-hidden="true" />{copied ? "Copied" : "Copy codes"}</Button>
  </div>;
}

function Notice({ state }: { state: TwoFactorState }) {
  return state.message ? <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

export function TwoFactorPanel({ enabled: initiallyEnabled }: { enabled: boolean }) {
  const [enabled, setEnabled] = useState(initiallyEnabled);
  const [round, setRound] = useState(0);
  const [freshCodes, setFreshCodes] = useState<string[] | undefined>();
  const [notice, setNotice] = useState<TwoFactorState>({});
  return <section className="panel profile-card two-factor-card" aria-labelledby="two-factor-heading">
    <header><span className="metric-icon green"><ShieldCheck size={18} aria-hidden="true" /></span><div>
      <h2 id="two-factor-heading">Two-step sign-in</h2>
      <p>{enabled ? "On. Signing in needs your password and a code from your authenticator app." : "Add a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password) to your password."}</p>
    </div></header>
    <Notice state={notice} />
    {enabled
      ? <Manage key={round} initialCodes={freshCodes} onOff={(state) => { setEnabled(false); setFreshCodes(undefined); setNotice(state); setRound(round + 1); }} />
      : <Setup key={round} onOn={(state) => { setEnabled(true); setFreshCodes(state.recoveryCodes); setNotice(state); setRound(round + 1); }} />}
  </section>;
}

function Setup({ onOn }: { onOn: (state: TwoFactorState) => void }) {
  const [setup, start, starting] = useActionState(startTwoFactor, {});
  const [confirmed, confirm, confirming] = useActionState(confirmTwoFactor, {});
  useEffect(() => { if (confirmed.enabled) onOn(confirmed); }, [confirmed, onOn]);
  if (!setup.secret) return <form action={start} className="form-stack">
    <PasswordInput name="current_password" label="Current password" autoComplete="current-password" state={setup} />
    <Notice state={setup} />
    <div className="form-actions"><Button type="submit" variant="primary" disabled={starting}>{starting ? "Starting…" : "Set up two-step sign-in"}</Button></div>
  </form>;
  return <form action={confirm} className="form-stack">
    <ol className="two-factor-steps">
      <li>Scan this code with your authenticator app.
        {/* The SVG is generated on the server from the setup link, not from user input. */}
        <div className="qr-code" role="img" aria-label="QR code for your authenticator app" dangerouslySetInnerHTML={{ __html: setup.qrSvg ?? "" }} />
        <details><summary>Can&apos;t scan it?</summary><p>On this phone, <a href={setup.uri}>open the authenticator app</a>, or enter this key by hand:</p><code className="setup-key">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code></details>
      </li>
      <li><label className="field">Enter the 6-digit code it shows<input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="123 456" /></label></li>
    </ol>
    <Notice state={confirmed} />
    <div className="form-actions"><Button type="submit" variant="primary" disabled={confirming}>{confirming ? "Checking…" : "Turn on"}</Button></div>
  </form>;
}

function Manage({ initialCodes, onOff }: { initialCodes?: string[]; onOff: (state: TwoFactorState) => void }) {
  const [codes, regenerate, regenerating] = useActionState(newRecoveryCodes, {});
  const [disabled, disable, disabling] = useActionState(disableTwoFactor, {});
  const [managing, setManaging] = useState<"codes" | "off" | null>(null);
  useEffect(() => { if (disabled.saved) onOff(disabled); }, [disabled, onOff]);
  const shownCodes = codes.recoveryCodes ?? initialCodes;
  return <div className="form-stack">
    {shownCodes && <RecoveryCodes codes={shownCodes} />}
    {codes.saved && <Notice state={codes} />}
    {managing === null && <div className="form-actions">
      <Button type="button" onClick={() => setManaging("codes")}>New recovery codes</Button>
      <Button type="button" variant="ghost" className="danger-text" onClick={() => setManaging("off")}>Turn off</Button>
    </div>}
    {managing === "codes" && !codes.saved && <form action={regenerate} className="form-stack">
      <PasswordInput name="current_password" label="Current password" autoComplete="current-password" state={codes} />
      <Notice state={codes} />
      <div className="form-actions"><Button type="submit" variant="primary" disabled={regenerating}>{regenerating ? "Making codes…" : "Make new codes"}</Button><Button type="button" onClick={() => setManaging(null)}>Cancel</Button></div>
    </form>}
    {managing === "off" && <form action={disable} className="form-stack">
      <p className="field-hint">Your account will be protected by your password only.</p>
      <PasswordInput name="current_password" label="Current password" autoComplete="current-password" state={disabled} />
      <Notice state={disabled} />
      <div className="form-actions"><Button type="submit" variant="danger" disabled={disabling}>{disabling ? "Turning off…" : "Turn off two-step sign-in"}</Button><Button type="button" onClick={() => setManaging(null)}>Cancel</Button></div>
    </form>}
  </div>;
}
