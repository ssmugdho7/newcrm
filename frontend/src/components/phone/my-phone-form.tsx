"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { saveMyPhone, type PhoneState } from "@/lib/phone-actions";
import { useT } from "@/components/i18n-provider";

export function MyPhoneForm({ value }: { value: string | null }) {
  const t = useT();
  const [state, action, pending] = useActionState<PhoneState, FormData>(saveMyPhone, {});
  return <form action={action} className="my-phone-form">
    <label className="field">{t("Phone number")}<input name="call_phone" type="tel" inputMode="tel" maxLength={30} defaultValue={value ?? ""} placeholder="(555) 123-4567" aria-describedby="my-phone-hint" /></label>
    <small id="my-phone-hint" className="field-hint">{t("When you call a customer from the CRM, this phone rings first. Customers see the business number, not yours.")}</small>
    <div className="form-actions compact"><Button type="submit" size="compact" disabled={pending}>{pending ? t("Saving…") : t("Save my number")}</Button>
      {state.message && <small className={state.saved ? "field-hint" : "field-error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</small>}</div>
  </form>;
}
