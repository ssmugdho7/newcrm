"use client";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { Eraser, PenLine, Undo2 } from "lucide-react";
import { Button, Panel } from "../ui";
import type { AnswerState } from "@/lib/agreement-actions";
import { useT } from "@/components/i18n-provider";

type Stroke = [x: number, y: number][];
const ink = { width: 2.2, color: "#111827" };

function draw(context: CanvasRenderingContext2D, strokes: Stroke[], shift: [number, number] = [0, 0]) {
  context.lineWidth = ink.width;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = ink.color;
  for (const stroke of strokes) {
    context.beginPath();
    stroke.forEach(([x, y], index) => index ? context.lineTo(x - shift[0], y - shift[1]) : context.moveTo(x - shift[0], y - shift[1]));
    if (stroke.length === 1) context.lineTo(stroke[0][0] - shift[0] + 0.1, stroke[0][1] - shift[1]);
    context.stroke();
  }
}

/** Only the inked part, so small initials stay readable inside a line of text. */
function cropped(strokes: Stroke[]) {
  const points = strokes.flat(), room = 4, scale = 2;
  const left = Math.min(...points.map(([x]) => x)) - room, top = Math.min(...points.map(([, y]) => y)) - room;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((Math.max(...points.map(([x]) => x)) + room - left) * scale);
  canvas.height = Math.ceil((Math.max(...points.map(([, y]) => y)) + room - top) * scale);
  const context = canvas.getContext("2d");
  context?.scale(scale, scale);
  if (context) draw(context, strokes, [left, top]);
  return canvas.toDataURL("image/png");
}

/** Pointer-drawn signature or initials (mouse, pen or finger), handed over as a PNG. */
export function SignaturePad({ onChange, small = false }: { onChange: (dataUrl: string) => void; small?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const drawing = useRef(false);
  const [count, setCount] = useState(0);
  const t = useT();

  const repaint = useCallback(() => {
    const element = canvas.current, context = element?.getContext("2d");
    if (!element || !context) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    element.width = element.clientWidth * ratio;
    element.height = element.clientHeight * ratio;
    context.scale(ratio, ratio);
    draw(context, strokes.current);
  }, []);
  // Turning a phone changes the box; what was drawn stays.
  useEffect(() => { repaint(); window.addEventListener("resize", repaint); return () => window.removeEventListener("resize", repaint); }, [repaint]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const box = event.currentTarget.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const done = () => {
    setCount(strokes.current.length);
    onChange(!strokes.current.length ? "" : small ? cropped(strokes.current) : canvas.current?.toDataURL("image/png") ?? "");
  };
  const keep = (next: Stroke[]) => { strokes.current = next; repaint(); done(); };
  return <div className={small ? "signature-pad small" : "signature-pad"}>
    <canvas ref={canvas} aria-label={small ? t("Initials box. Draw your initials with a mouse, pen or finger.") : t("Signature box. Draw your signature with a mouse, pen or finger.")} role="img"
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drawing.current = true; strokes.current.push([point(event)]); }}
      onPointerMove={(event) => { if (!drawing.current) return; const stroke = strokes.current.at(-1), context = event.currentTarget.getContext("2d"); stroke?.push(point(event)); if (stroke && context) draw(context, [stroke.slice(-2)]); }}
      onPointerUp={() => { if (!drawing.current) return; drawing.current = false; done(); }}
      onPointerCancel={() => { if (!drawing.current) return; drawing.current = false; done(); }} />
    <span className="pad-tools"><Button type="button" size="compact" variant="ghost" disabled={!count} onClick={() => keep(strokes.current.slice(0, -1))}><Undo2 size={15} aria-hidden="true" />{t("Undo")}</Button>
      <Button type="button" size="compact" variant="ghost" onClick={() => keep([])}><Eraser size={15} aria-hidden="true" />{t("Clear")}</Button></span>
  </div>;
}

const lettersOf = (name: string) => name.trim().split(/\s+/).filter(Boolean).map((part) => part[0].toUpperCase()).join("").slice(0, 12);

type SignedKind = "contract" | "proposal" | "estimate";
const words: Record<SignedKind, { decline: string; declining: string; agree: string; sign: string }> = {
  contract: { decline: "Decline contract", declining: "Decline this contract", sign: "Sign contract", agree: "I have read this contract and agree to its terms. My typed name and drawn signature are my electronic signature." },
  proposal: { decline: "Decline proposal", declining: "Decline this proposal", sign: "Sign proposal", agree: "I have read this proposal and agree to its terms. My typed name and drawn signature are my electronic signature." },
  estimate: { decline: "Decline estimate", declining: "Decline this estimate", sign: "Accept estimate", agree: "I have read this estimate and accept it. My typed name and drawn signature are my electronic signature." },
};

type SignFormProps = {
  action: (state: AnswerState, data: FormData) => Promise<AnswerState>; kind: SignedKind; askEmail: boolean; defaultName?: string;
  /** The text has places to initial, so the signer draws their initials once and they go in every one. */
  askInitials?: boolean;
  /** Which text is on the page, so nobody signs one that changed meanwhile. */
  version?: string;
};

export function SignForm({ action, kind, askEmail, defaultName = "", askInitials = false, version }: SignFormProps) {
  const [name, setName] = useState(defaultName);
  const [letters, setLetters] = useState<string>();
  const [initials, setInitials] = useState("");
  const [state, submit, pending] = useActionState(action, {});
  const [signature, setSignature] = useState("");
  const [declining, setDeclining] = useState(false);
  const t = useT();
  const say = words[kind];
  if (state.saved) return <p className="notice success" role="status">{t(state.message ?? "")}</p>;
  return <Panel className="agreement-sign">
    <h2><PenLine size={18} aria-hidden="true" /> {declining ? t(say.declining) : t("Accept and sign")}</h2>
    {declining ? <form action={submit} className="form-stack">
      <input type="hidden" name="decision" value="decline" />
      {version && <input type="hidden" name="version" value={version} />}
      {askEmail && <label className="field">{t("Your email (optional)")}<input name="email" type="email" maxLength={254} autoComplete="email" /></label>}
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="submit" variant="danger" disabled={pending}>{pending ? t("Sending…") : t(say.decline)}</Button><Button type="button" onClick={() => setDeclining(false)}>{t("Back")}</Button></div>
    </form>
    : <form action={submit} className="form-stack">
      <input type="hidden" name="decision" value="accept" />
      <input type="hidden" name="signature" value={signature} />
      {version && <input type="hidden" name="version" value={version} />}
      <label className="field">{t("Full name")}<input name="name" required maxLength={120} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(state.fields?.name) || undefined} /></label>
      {askEmail && <label className="field">{t("Email")}<input name="email" type="email" maxLength={254} autoComplete="email" /></label>}
      {askInitials && <div className="initials-row">
        <input type="hidden" name="initials_image" value={initials} />
        <label className="field">{t("Your initials")}<input name="initials" required maxLength={12} autoComplete="off" value={letters ?? lettersOf(name)} onChange={(event) => setLetters(event.target.value)} /></label>
        <div className="field"><span>{t("Draw your initials")}</span><SignaturePad small onChange={setInitials} /><small className="field-hint">{t("They go in every place that asks for your initials.")}</small>
          {state.fields?.initials_image && <small className="field-error">{t(state.fields.initials_image[0])}</small>}</div>
      </div>}
      <div className="field"><span id="signature-label">{t("Signature")}</span><SignaturePad onChange={setSignature} />
        {state.fields?.signature && <small className="field-error">{t(state.fields.signature[0])}</small>}</div>
      <label className="checkbox-row"><input type="checkbox" name="agree" required /> {t(say.agree)}</label>
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="submit" variant="primary" disabled={pending || !signature || (askInitials && !initials)}>{pending ? t("Signing…") : t(say.sign)}</Button>
        <Button type="button" variant="ghost" onClick={() => setDeclining(true)}>{t("Decline")}</Button></div>
    </form>}
  </Panel>;
}
