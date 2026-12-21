"use client";
import { useState, useTransition } from "react";
import { PhoneOutgoing } from "lucide-react";
import { Button } from "@/components/ui";
import { useBrowserPhone } from "./browser-phone";
import { placeCall, type PhoneState } from "@/lib/phone-actions";

/** Places a call through the persistent browser phone. */
export function CallButton({ phone, display, subject }: { phone: string; display: string; subject: { type: "lead" | "customer"; id: number } | null }) {
  const browser = useBrowserPhone();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<PhoneState>({});
  return <div className="call-button">
    <Button type="button" size="compact" variant="primary" disabled={pending || browser?.busy} onClick={() => start(async () => browser ? await browser.dial(phone, subject) : setResult(await placeCall(phone, subject)))}>
      <PhoneOutgoing size={14} aria-hidden="true" />{pending ? "Calling…" : `Call ${display}`}
    </Button>
    {result.message && <small className={result.saved ? "field-hint" : "field-error"} role={result.saved ? "status" : "alert"}>{result.message}</small>}
  </div>;
}
