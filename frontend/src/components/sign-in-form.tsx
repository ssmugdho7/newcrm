"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { Button, IconButton } from "./ui";
import { signIn } from "@/lib/actions";
import type { Area } from "@/lib/crm";

export function SignInForm({ area }: { area: Area }) {
  const [state, action, pending] = useActionState(signIn.bind(null, area), {});
  const [visible, setVisible] = useState(false);
  const [email, setEmail] = useState("");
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
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <Button type="submit" variant="primary" className="sign-in-button" disabled={pending} aria-busy={pending}>
      {pending ? <><span className="spinner" aria-hidden="true" />Signing in…</> : <>Sign in<ArrowRight size={17} aria-hidden="true" /></>}
    </Button>
  </form>;
}
