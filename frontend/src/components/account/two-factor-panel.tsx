"use client";
import { useActionState, useEffect, useState } from "react";
import { Copy, ShieldCheck } from "lucide-react";
import { Button } from "../ui";
import { PasswordInput } from "./password-forms";
import { confirmTwoFactor, disableTwoFactor, newRecoveryCodes, startTwoFactor, type TwoFactorState } from "@/lib/account-actions";
import { useT } from "@/components/i18n-provider";

function RecoveryCodes({ codes }: { codes: string[] }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return <div className="recovery-codes">
    <p><strong>{t("Save these recovery codes")}</strong> {t("in a password manager or print them. Each one signs you in once if you lose your phone. They won't be shown again.")}</p>
    <ol>{codes.map((code) => <li key={code}><code>{code}</code></li>)}</ol>
    <Button type="button" onClick={() => { void navigator.clipboard?.writeText(codes.join("\n")).then(() => setCopied(true)); }}><Copy size={16} aria-hidden="true" />{copied ? t("Copied") : t("Copy codes")}</Button>
  </div>;
}

function Notice({ state }: { state: TwoFactorState }) {
  const t = useT();
  return state.message ? <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

export function TwoFactorPanel({ enabled: initiallyEnabled }: { enabled: boolean }) {
  const t = useT();
  const [enabled, setEnabled] = useState(initiallyEnabled);
  const [round, setRound] = useState(0);
  const [freshCodes, setFreshCodes] = useState<string[] | undefined>();
  const [notice, setNotice] = useState<TwoFactorState>({});
  return <section className="panel profile-card two-factor-card" aria-labelledby="two-factor-heading">
    <header><span className="metric-icon green"><ShieldCheck size={18} aria-hidden="true" /></span><div>
      <h2 id="two-factor-heading">{t("Two-step sign-in")}</h2>
      <p>{enabled ? t("On. Signing in needs your password and a code from your authenticator app.") : t("Add a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password) to your password.")}</p>
    </div></header>
    <Notice state={notice} />
    {enabled
      ? <Manage key={round} initialCodes={freshCodes} onOff={(state) => { setEnabled(false); setFreshCodes(undefined); setNotice(state); setRound(round + 1); }} />
      : <Setup key={round} onOn={(state) => { setEnabled(true); setFreshCodes(state.recoveryCodes); setNotice(state); setRound(round + 1); }} />}
  </section>;
}

function Setup({ onOn }: { onOn: (state: TwoFactorState) => void }) {
  const t = useT();
  const [setup, start, starting] = useActionState(startTwoFactor, {});
  const [confirmed, confirm, confirming] = useActionState(confirmTwoFactor, {});
  useEffect(() => { if (confirmed.enabled) onOn(confirmed); }, [confirmed, onOn]);
  if (!setup.secret) return <form action={start} className="form-stack">
    <PasswordInput name="current_password" label={t("Current password")} autoComplete="current-password" state={setup} />
    <Notice state={setup} />
    <div className="form-actions"><Button type="submit" variant="primary" disabled={starting}>{starting ? t("Starting…") : t("Set up two-step sign-in")}</Button></div>
  </form>;
  return <form action={confirm} className="form-stack">
    <ol className="two-factor-steps">
      <li>{t("Scan this code with your authenticator app.")}
        {/* The SVG is generated on the server from the setup link, not from user input. */}
        <div className="qr-code" role="img" aria-label={t("QR code for your authenticator app")} dangerouslySetInnerHTML={{ __html: setup.qrSvg ?? "" }} />
        <details><summary>{t("Can't scan it?")}</summary><p>{t("On this phone,")} <a href={setup.uri}>{t("open the authenticator app")}</a>, {t("or enter this key by hand:")}</p><code className="setup-key">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code></details>
      </li>
      <li><label className="field">{t("Enter the 6-digit code it shows")}<input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="123 456" /></label></li>
    </ol>
    <Notice state={confirmed} />
    <div className="form-actions"><Button type="submit" variant="primary" disabled={confirming}>{confirming ? t("Checking…") : t("Turn on")}</Button></div>
  </form>;
}

function Manage({ initialCodes, onOff }: { initialCodes?: string[]; onOff: (state: TwoFactorState) => void }) {
  const t = useT();
  const [codes, regenerate, regenerating] = useActionState(newRecoveryCodes, {});
  const [disabled, disable, disabling] = useActionState(disableTwoFactor, {});
  const [managing, setManaging] = useState<"codes" | "off" | null>(null);
  useEffect(() => { if (disabled.saved) onOff(disabled); }, [disabled, onOff]);
  const shownCodes = codes.recoveryCodes ?? initialCodes;
  return <div className="form-stack">
    {shownCodes && <RecoveryCodes codes={shownCodes} />}
    {codes.saved && <Notice state={codes} />}
    {managing === null && <div className="form-actions">
      <Button type="button" onClick={() => setManaging("codes")}>{t("New recovery codes")}</Button>
      <Button type="button" variant="ghost" className="danger-text" onClick={() => setManaging("off")}>{t("Turn off")}</Button>
    </div>}
    {managing === "codes" && !codes.saved && <form action={regenerate} className="form-stack">
      <PasswordInput name="current_password" label={t("Current password")} autoComplete="current-password" state={codes} />
      <Notice state={codes} />
      <div className="form-actions"><Button type="submit" variant="primary" disabled={regenerating}>{regenerating ? t("Making codes…") : t("Make new codes")}</Button><Button type="button" onClick={() => setManaging(null)}>{t("Cancel")}</Button></div>
    </form>}
    {managing === "off" && <form action={disable} className="form-stack">
      <p className="field-hint">{t("Your account will be protected by your password only.")}</p>
      <PasswordInput name="current_password" label={t("Current password")} autoComplete="current-password" state={disabled} />
      <Notice state={disabled} />
      <div className="form-actions"><Button type="submit" variant="danger" disabled={disabling}>{disabling ? t("Turning off…") : t("Turn off two-step sign-in")}</Button><Button type="button" onClick={() => setManaging(null)}>{t("Cancel")}</Button></div>
    </form>}
  </div>;
}
