"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui";
import { sendText, type PhoneState } from "@/lib/phone-actions";
import { textStatus, triggerLabel, type TextMessage } from "@/lib/phone";
import { useT } from "@/components/i18n-provider";
import { intlLocale, type T } from "@/lib/i18n";

const when = (iso: string | null, t: T) => iso ? new Intl.DateTimeFormat(intlLocale(t.locale), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(new Date(iso)) : "";

/** A text conversation as bubbles, newest at the bottom, with the send box under it. */
export function TextThread({ texts, phone, subject, canSend, optedOut, label }: {
  texts: TextMessage[]; phone: string | null; subject: { type: "lead" | "customer"; id: number } | null; canSend: boolean; optedOut: boolean; label: string;
}) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const [state, action, pending] = useActionState<PhoneState, FormData>(async (previous, data) => {
    const result = await sendText(phone ?? "", subject, previous, data);
    if (result.saved) setDraft("");
    return result;
  }, {});
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [texts.length]);
  const segments = Math.max(1, Math.ceil(draft.length / 160));
  return <div className="text-thread">
    {texts.length ? <ol className="text-bubbles" aria-label={label}>
      {texts.map((text) => <li key={text.id} className={text.direction === "inbound" ? "from-them" : "from-us"}>
        <p className="preserve-lines">{text.body}</p>
        <small>{when(text.created_at, t)}
          {text.direction === "outbound" && <> · {t(text.by?.name ?? (triggerLabel[text.trigger] || "Sent"))} · <span className={["failed", "undelivered"].includes(text.status) ? "text-failed" : undefined}>{t(textStatus[text.status] ?? text.status)}</span></>}
        </small>
        {text.error && <small className="text-failed">{text.error}</small>}
      </li>)}
      <li ref={end} aria-hidden="true" className="text-end" />
    </ol> : <p className="work-empty">{t("No texts yet.")}</p>}
    {optedOut && <p className="notice info">{t("This number replied STOP. Texts to it are blocked until they reply START.")}</p>}
    {canSend && !optedOut && <form action={action} className="text-compose">
      {phone === null && <label className="field">{t("To")}<input name="phone" type="tel" inputMode="tel" required maxLength={30} placeholder="(555) 123-4567" autoComplete="off" /></label>}
      <label className="field"><span className="visually-hidden">{t("Text message")}</span>
        <textarea name="body" rows={2} maxLength={1600} required value={draft} placeholder={t("Write a text…")} onChange={(event) => setDraft(event.target.value)}
          aria-describedby="text-count" onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && draft.trim()) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} /></label>
      <div className="text-compose-actions"><small id="text-count" className="field-hint">{draft.length > 160 ? `${t("{count} characters", { count: draft.length })} · ${t("{segments} texts", { segments })}` : t("{count} characters", { count: draft.length })}</small>
        <Button type="submit" variant="primary" size="compact" disabled={pending || !draft.trim()}><Send size={14} aria-hidden="true" />{pending ? t("Sending…") : t("Send")}</Button></div>
      {state.message && !state.saved && <p className="field-error" role="alert">{t(state.message)}</p>}
    </form>}
  </div>;
}
