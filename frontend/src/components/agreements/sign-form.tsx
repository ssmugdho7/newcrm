"use client";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { Eraser, PenLine } from "lucide-react";
import { Button, Panel } from "../ui";
import type { AnswerState } from "@/lib/agreement-actions";
import { useT } from "@/components/i18n-provider";

/** Pointer-drawn signature (mouse, pen or finger). The PNG goes in a hidden field named "signature". */
export function SignaturePad({ onChange }: { onChange: (dataUrl: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const strokes = useRef(0);
  const t = useT();

  const setup = useCallback(() => {
    const element = canvas.current;
    if (!element) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    element.width = element.clientWidth * ratio;
    element.height = element.clientHeight * ratio;
    const context = element.getContext("2d");
    if (!context) return;
    context.scale(ratio, ratio);
    context.lineWidth = 2.2;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#111827";
  }, []);
  useEffect(setup, [setup]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top] as const;
  };
  return <div className="signature-pad">
    <canvas ref={canvas} aria-label={t("Signature box. Draw your signature with a mouse, pen or finger.")} role="img"
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drawing.current = true; const ctx = event.currentTarget.getContext("2d"); const [x, y] = point(event); ctx?.beginPath(); ctx?.moveTo(x, y); }}
      onPointerMove={(event) => { if (!drawing.current) return; const ctx = event.currentTarget.getContext("2d"); const [x, y] = point(event); ctx?.lineTo(x, y); ctx?.stroke(); }}
      onPointerUp={(event) => { if (!drawing.current) return; drawing.current = false; strokes.current += 1; onChange(event.currentTarget.toDataURL("image/png")); }}
      onPointerCancel={() => { drawing.current = false; }} />
    <Button type="button" size="compact" variant="ghost" onClick={() => { const element = canvas.current; element?.getContext("2d")?.clearRect(0, 0, element.width, element.height); strokes.current = 0; onChange(""); }}>
      <Eraser size={15} aria-hidden="true" />{t("Clear")}
    </Button>
  </div>;
}

export function SignForm({ action, kind, askEmail, defaultName = "" }: { action: (state: AnswerState, data: FormData) => Promise<AnswerState>; kind: "contract" | "proposal"; askEmail: boolean; defaultName?: string }) {
  const [state, submit, pending] = useActionState(action, {});
  const [signature, setSignature] = useState("");
  const [declining, setDeclining] = useState(false);
  const t = useT();
  const contract = kind === "contract";
  if (state.saved) return <p className="notice success" role="status">{t(state.message ?? "")}</p>;
  return <Panel className="agreement-sign">
    <h2><PenLine size={18} aria-hidden="true" /> {declining ? (contract ? t("Decline this contract") : t("Decline this proposal")) : t("Accept and sign")}</h2>
    {declining ? <form action={submit} className="form-stack">
      <input type="hidden" name="decision" value="decline" />
      {askEmail && <label className="field">{t("Your email (optional)")}<input name="email" type="email" maxLength={254} autoComplete="email" /></label>}
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="submit" variant="danger" disabled={pending}>{pending ? t("Sending…") : contract ? t("Decline contract") : t("Decline proposal")}</Button><Button type="button" onClick={() => setDeclining(false)}>{t("Back")}</Button></div>
    </form>
    : <form action={submit} className="form-stack">
      <input type="hidden" name="decision" value="accept" />
      <input type="hidden" name="signature" value={signature} />
      <label className="field">{t("Full name")}<input name="name" required maxLength={120} autoComplete="name" defaultValue={defaultName} aria-invalid={Boolean(state.fields?.name) || undefined} /></label>
      {askEmail && <label className="field">{t("Email")}<input name="email" type="email" maxLength={254} autoComplete="email" /></label>}
      <div className="field"><span id="signature-label">{t("Signature")}</span><SignaturePad onChange={setSignature} />
        {state.fields?.signature && <small className="field-error">{t(state.fields.signature[0])}</small>}</div>
      <label className="checkbox-row"><input type="checkbox" name="agree" required /> {contract ? t("I have read this contract and agree to its terms. My typed name and drawn signature are my electronic signature.") : t("I have read this proposal and agree to its terms. My typed name and drawn signature are my electronic signature.")}</label>
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="submit" variant="primary" disabled={pending || !signature}>{pending ? t("Signing…") : contract ? t("Sign contract") : t("Sign proposal")}</Button>
        <Button type="button" variant="ghost" onClick={() => setDeclining(true)}>{t("Decline")}</Button></div>
    </form>}
  </Panel>;
}
