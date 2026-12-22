"use client";
import { useActionState } from "react";
import { KeyRound, UserRound } from "lucide-react";
import { Button } from "../ui";
import { FieldError, PasswordInput } from "./password-forms";
import { changePassword, updateProfile } from "@/lib/account-actions";
import { TwoFactorPanel } from "./two-factor-panel";
import type { Area } from "@/lib/crm";
import { useT } from "@/components/i18n-provider";
import { localeNames, type Locale } from "@/lib/i18n";

export function ProfileForms({ area, name, email, role, emailNotifications = true, twoFactor = false, locale }: { area: Area; name: string; email: string; role: string; emailNotifications?: boolean; twoFactor?: boolean; locale?: Locale }) {
  const t = useT();
  const [profile, saveProfile, savingProfile] = useActionState(updateProfile.bind(null, area), {});
  const [password, savePassword, savingPassword] = useActionState(changePassword.bind(null, area), {});
  return <div className="profile-grid">
    <section className="panel profile-card" aria-labelledby="profile-heading">
      <header><span className="metric-icon blue"><UserRound size={18} aria-hidden="true" /></span><div><h2 id="profile-heading">{t("Your details")}</h2><p>{area === "customer" ? t("How your name appears to the Smart Choice team.") : t("How your name appears to your team and customers.")}</p></div></header>
      <form action={saveProfile} className="form-stack">
        <label className="field">{t("Full name")}<input name="name" required maxLength={120} defaultValue={name} autoComplete="name" aria-invalid={Boolean(profile.fields?.name) || undefined} /><FieldError state={profile} name="name" /></label>
        <label className="field">{t("Email address")}<input value={email} readOnly disabled /><small className="field-hint">{area === "staff" ? t("Ask an administrator to change your email.") : t("Contact us to change your email.")}</small></label>
        {locale && <label className="field">{t("Language")}<select name="locale" defaultValue={locale}>{(Object.keys(localeNames) as Locale[]).map((value) => <option key={value} value={value} lang={value}>{t(localeNames[value])}</option>)}</select><small className="field-hint">{area === "staff" ? t("Your screens, alerts and emails use this language.") : t("The customer portal shows in this language.")}</small></label>}
        <label className="checkbox-row"><input type="checkbox" name="email_notifications" defaultChecked={emailNotifications} />{area === "customer" ? t("Email me new invoices, estimates and support replies") : t("Email me my CRM alerts (assignments, new tickets and replies)")}</label>
        {area === "staff" && <p className="profile-role">{t("Role:")} <strong>{role === "admin" ? t("Administrator") : t("Staff")}</strong></p>}
        {profile.message && <p className={`notice ${profile.saved ? "success" : "error"}`} role={profile.saved ? "status" : "alert"}>{t(profile.message)}</p>}
        <div className="form-actions"><Button type="submit" variant="primary" disabled={savingProfile} aria-busy={savingProfile}>{savingProfile ? t("Saving…") : t("Save details")}</Button></div>
      </form>
    </section>
    <section className="panel profile-card" aria-labelledby="password-heading">
      <header><span className="metric-icon violet"><KeyRound size={18} aria-hidden="true" /></span><div><h2 id="password-heading">{t("Password")}</h2><p>{t("Changing it signs you out on your other devices.")}</p></div></header>
      <form action={savePassword} className="form-stack">
        <PasswordInput name="current_password" label={t("Current password")} autoComplete="current-password" state={password} />
        <PasswordInput name="password" label={t("New password")} autoComplete="new-password" state={password} hint={t("At least 12 characters, with letters and numbers.")} />
        <PasswordInput name="password_confirmation" label={t("Confirm new password")} autoComplete="new-password" state={password} />
        {password.message && <p className={`notice ${password.saved ? "success" : "error"}`} role={password.saved ? "status" : "alert"}>{t(password.message)}</p>}
        <div className="form-actions"><Button type="submit" variant="primary" disabled={savingPassword} aria-busy={savingPassword}>{savingPassword ? t("Changing…") : t("Change password")}</Button></div>
      </form>
    </section>
    {area === "staff" && <TwoFactorPanel enabled={twoFactor} />}
  </div>;
}
