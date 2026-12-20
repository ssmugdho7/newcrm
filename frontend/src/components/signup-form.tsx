"use client";
import { useActionState, useState } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { Button, IconButton } from "./ui";
import { registerCustomer, type SignupState } from "@/lib/actions";

/** The customer's own sign-up form. Values typed in come back after a refused try, except the passwords. */
export function SignupForm() {
  const [state, action, pending] = useActionState<SignupState, FormData>(registerCustomer, {});
  const [visible, setVisible] = useState(false);
  const value = (name: keyof NonNullable<SignupState["values"]>) => state.values?.[name] ?? "";
  const error = (name: string) => state.fields?.[name]?.[0];
  const input = (name: keyof NonNullable<SignupState["values"]>, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, optional = false) =>
    <div className="field">
      <label htmlFor={`signup-${name}`}>{label}{optional && <span className="muted"> (optional)</span>}</label>
      <input id={`signup-${name}`} name={name} defaultValue={value(name)} required={!optional} aria-invalid={Boolean(error(name))}
        aria-describedby={error(name) ? `signup-${name}-error` : undefined} {...extra} />
      {error(name) && <small id={`signup-${name}-error`} className="field-error">{error(name)}</small>}
    </div>;

  return <form action={action} className="form-stack" key={state.attempt ?? 0}>
    {input("name", "Your name", { autoComplete: "name", maxLength: 200, autoFocus: true })}
    {input("company", "Company", { autoComplete: "organization", maxLength: 200 }, true)}
    {input("email", "Email address", { type: "email", autoComplete: "email", maxLength: 254, placeholder: "you@example.com" })}
    {input("phone", "Phone", { type: "tel", autoComplete: "tel", maxLength: 50 })}
    {input("address", "Street address", { autoComplete: "street-address", maxLength: 255 })}
    <div className="signup-place">
      {input("city", "City", { autoComplete: "address-level2", maxLength: 100 })}
      {input("state", "State", { autoComplete: "address-level1", maxLength: 100 })}
      {input("zip", "ZIP code", { autoComplete: "postal-code", inputMode: "numeric", maxLength: 20 })}
    </div>
    <label className="field">Language for emails and the portal
      <select name="locale" defaultValue={value("locale") || "en"}><option value="en">English</option><option value="es">Español</option></select></label>
    <div className="field">
      <label htmlFor="signup-password">Password</label>
      <div className="password-field">
        <input id="signup-password" name="password" type={visible ? "text" : "password"} required minLength={12} maxLength={72} autoComplete="new-password"
          aria-invalid={Boolean(error("password"))} aria-describedby="signup-password-help" />
        <IconButton type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</IconButton>
      </div>
      <small id="signup-password-help" className="muted">At least 12 characters. A short sentence is easy to remember.</small>
      {error("password") && <small className="field-error">{error("password")}</small>}
    </div>
    <label className="field">Repeat the password
      <input name="password_confirmation" type={visible ? "text" : "password"} required minLength={12} maxLength={72} autoComplete="new-password" /></label>
    {/* People never see this; form-filling bots do. */}
    <div className="signup-trap" aria-hidden="true">
      <label>Company website<input name="company_website" tabIndex={-1} autoComplete="off" /></label>
    </div>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <Button type="submit" variant="primary" className="sign-in-button" disabled={pending} aria-busy={pending}>
      {pending ? <><span className="spinner" aria-hidden="true" />Creating your account…</> : <>Create account<ArrowRight size={17} aria-hidden="true" /></>}
    </Button>
  </form>;
}
