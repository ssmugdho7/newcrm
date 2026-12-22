"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CreditCard, LockKeyhole } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { payInvoice, type PayState } from "@/lib/payment-actions";
import { useT } from "@/components/i18n-provider";

export type PaymentOptions = {
  enabled: boolean;
  choices: { key: "balance" | "instalment"; label: string; amount_cents: number }[];
  square: { application_id: string; location_id: string; environment: "sandbox" | "production"; script_url: string } | null;
};
type Target = { area: "link"; id: number; hash: string } | { area: "portal"; id: number };
type SquareCard = { attach(selector: string): Promise<void>; tokenize(details?: object): Promise<{ status: string; token?: string; errors?: { message: string }[] }>; destroy(): Promise<void> };
type SquareGlobal = { payments(appId: string, locationId: string): Promise<{ card(): Promise<SquareCard> }> };

const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
const allowedScripts = ["https://sandbox.web.squarecdn.com/v1/square.js", "https://web.squarecdn.com/v1/square.js"];

function loadSquare(url: string): Promise<SquareGlobal> {
  const existing = (window as unknown as { Square?: SquareGlobal }).Square;
  if (existing) return Promise.resolve(existing);
  if (!allowedScripts.includes(url)) return Promise.reject(new Error("Unexpected payment script."));
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = url;
    script.async = true;
    script.onload = () => {
      const square = (window as unknown as { Square?: SquareGlobal }).Square;
      if (square) resolve(square); else reject(new Error("Square did not load."));
    };
    script.onerror = () => reject(new Error("Square did not load."));
    document.head.appendChild(script);
  });
}

/**
 * Card payment for an invoice. Square's own fields collect the card inside their frame and hand
 * back a one-time token; the token goes to the CRM's server, which charges it.
 */
export function PayOnline({ target, options }: { target: Target; options: PaymentOptions }) {
  const id = useId().replace(/:/g, "");
  const card = useRef<SquareCard | null>(null);
  const t = useT();
  const [choice, setChoice] = useState(options.choices[0]?.key ?? "balance");
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [state, setState] = useState<PayState>({});
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!options.square) return;
    let cancelled = false;
    const square = options.square;
    loadSquare(square.script_url)
      .then((sdk) => sdk.payments(square.application_id, square.location_id))
      .then((payments) => payments.card())
      .then(async (created) => {
        if (cancelled) { await created.destroy(); return; }
        await created.attach(`#card-${id}`);
        card.current = created;
        setReady(true);
      })
      .catch(() => { if (!cancelled) setLoadError(true); });
    return () => { cancelled = true; void card.current?.destroy(); card.current = null; };
  }, [options.square, id]);

  if (!options.enabled || !options.square) return null;
  const selected = options.choices.find((option) => option.key === choice) ?? options.choices[0];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!card.current || pending || !selected) return;
    setPending(true);
    setState({});
    let sent = false;
    try {
      const result = await card.current.tokenize({
        amount: (selected.amount_cents / 100).toFixed(2), currencyCode: "USD", intent: "CHARGE", customerInitiated: true, sellerKeyedIn: false, billingContact: {},
      });
      if (result.status !== "OK" || !result.token) {
        setState({ message: result.errors?.[0]?.message ?? t("Check the card details and try again.") });
        return;
      }
      // Each token is single use; a fresh key per attempt lets Square drop accidental repeats of this one.
      sent = true;
      setState(await payInvoice(target, selected.key, result.token, crypto.randomUUID()));
    } catch {
      // Once the card was sent, a lost answer doesn't mean the charge failed.
      setState({ message: sent ? t("We could not confirm this payment. Before you try again, wait a few minutes and reload the page to see if it went through.") : t("The payment could not be sent. Check your connection and try again.") });
    } finally {
      setPending(false);
    }
  }

  if (state.paid || state.processing) {
    return <Panel className="pay-online no-print"><p className="notice success" role="status">{state.message && t(state.message)}</p></Panel>;
  }

  return <Panel className="pay-online no-print">
    <h2><CreditCard size={17} aria-hidden="true" /> {t("Pay by card")}</h2>
    {options.square.environment === "sandbox" && <p className="notice info">{t("Test mode: use a Square test card. No real money moves.")}</p>}
    <form onSubmit={submit} className="form-stack" aria-describedby={`secure-${id}`}>
      {options.choices.length > 1 && <fieldset className="pay-choices">
        <legend>{t("Amount")}</legend>
        {options.choices.map((option) => <label key={option.key} className="checkbox-row">
          <input type="radio" name="choice" value={option.key} checked={choice === option.key} onChange={() => setChoice(option.key)} />
          {option.key === "instalment" && option.label.startsWith("Pay ") ? t("Pay {what}", { what: t(option.label.slice(4)) }) : t(option.label)} <strong>{usd(option.amount_cents)}</strong>
        </label>)}
      </fieldset>}
      <div className="field"><span id={`card-label-${id}`}>{t("Card")}</span>
        <div id={`card-${id}`} className="square-card" aria-labelledby={`card-label-${id}`} aria-busy={!ready} />
        {!ready && !loadError && <small className="field-hint">{t("Loading the secure card form…")}</small>}
        {loadError && <p className="notice error" role="alert">{t("The card form didn’t load. Check your connection or try another browser.")}</p>}
      </div>
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div><Button variant="primary" disabled={!ready || pending}>{pending ? t("Paying…") : t("Pay {amount}", { amount: selected ? usd(selected.amount_cents) : "" })}</Button></div>
      <p id={`secure-${id}`} className="field-hint"><LockKeyhole size={13} aria-hidden="true" /> {t("Your card details go straight to Square and never touch our servers.")}</p>
    </form>
  </Panel>;
}
