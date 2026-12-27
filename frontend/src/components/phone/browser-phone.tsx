"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { Call, Device } from "@twilio/voice-sdk";
import { PhoneCall } from "lucide-react";
import { browserPhoneToken, phoneColleagues, prepareBrowserCall, type PhoneColleague } from "@/lib/browser-phone-actions";
import styles from "./browser-phone.module.css";
import { useT } from "@/components/i18n-provider";

type Subject = { type: "lead" | "customer"; id: number };
type Phone = { dial: (number: string, subject?: Subject | null) => Promise<void>; busy: boolean };
const PhoneContext = createContext<Phone | null>(null);
export const useBrowserPhone = () => useContext(PhoneContext);

export function BrowserPhone({ children }: { children: React.ReactNode }) {
  const t = useT();
  const device = useRef<Device | null>(null);
  const current = useRef<Call | null>(null);
  const pending = useRef(false);
  const mounted = useRef(true);
  const releaseTab = useRef<(() => void) | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hasCall, setHasCall] = useState(false);
  const [incoming, setIncoming] = useState(false);
  const [muted, setMuted] = useState(false);
  const [number, setNumber] = useState("");
  const [status, setStatus] = useState("Enable your browser phone to make and receive calls.");
  const [expanded, setExpanded] = useState(false);
  const [colleagues, setColleagues] = useState<PhoneColleague[] | null>(null);

  useEffect(() => {
    mounted.current = true;
    const leave = (event: BeforeUnloadEvent) => { if (current.current) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", leave);
    return () => { mounted.current = false; device.current?.destroy(); device.current = null; releaseTab.current?.(); window.removeEventListener("beforeunload", leave); };
  }, []);

  // Loaded the first time the phone opens; after a failed load, opening it again retries.
  useEffect(() => {
    if (!expanded || colleagues) return;
    let active = true;
    void phoneColleagues().catch(() => null).then((list) => { if (active && list) setColleagues(list); });
    return () => { active = false; };
  }, [expanded, colleagues]);

  function attach(call: Call, ringing: boolean) {
    current.current = call; setHasCall(true); setBusy(true); setIncoming(ringing); setMuted(false); setExpanded(true);
    setStatus(ringing ? t("Incoming call from {From}", { From: call.parameters.From || t("unknown caller") }) : t("Calling…"));
    const end = () => { if (current.current !== call || !mounted.current) return; current.current = null; setHasCall(false); setBusy(false); setIncoming(false); setMuted(false); setStatus(t("Call ended. Ready for calls.")); };
    call.on("accept", () => { if (mounted.current && current.current === call) { setIncoming(false); setStatus(t("Call connected")); } });
    for (const event of ["disconnect", "cancel", "reject"] as const) call.on(event, end);
    call.on("error", () => { end(); if (mounted.current) setStatus(t("The call disconnected. Check your microphone and connection.")); });
  }

  async function enable() {
    if (pending.current || current.current) return null;
    if (device.current?.state === "registered") return device.current;
    device.current?.destroy(); device.current = null;
    pending.current = true; setBusy(true); setStatus(t("Connecting browser phone…"));
    let created: Device | null = null;
    try {
      if (navigator.locks && !releaseTab.current) {
        const locked = await new Promise<boolean>((resolve) => {
          void navigator.locks.request("newcrm-browser-phone", { ifAvailable: true }, async (lock) => {
            if (!lock) { resolve(false); return; }
            await new Promise<void>((release) => { releaseTab.current = release; resolve(true); });
          });
        });
        if (!locked) throw new Error("Your browser phone is enabled in another tab. Use that tab or disable it there first.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      const result = await browserPhoneToken();
      if ("error" in result) throw new Error(result.error);
      if (!mounted.current) { releaseTab.current?.(); return null; }
      const { Device: TwilioDevice } = await import("@twilio/voice-sdk");
      created = new TwilioDevice(result.token, { tokenRefreshMs: 60000, closeProtection: true });
      const owned = created;
      device.current = owned;
      owned.on("registered", () => { if (mounted.current) { setReady(true); setStatus(t("Ready for browser calls. Keep this tab open.")); } });
      owned.on("unregistered", () => { if (mounted.current) { setReady(false); setStatus(t("Browser phone disconnected. Disable and enable it to reconnect.")); } });
      owned.on("error", () => { if (mounted.current) setStatus(t("Browser phone connection failed. Disable and enable it to reconnect.")); });
      owned.on("tokenWillExpire", async () => {
        const refreshed = await browserPhoneToken().catch(() => null);
        if (device.current !== owned || !mounted.current) return;
        if (refreshed && "token" in refreshed) owned.updateToken(refreshed.token);
        else { owned.destroy(); device.current = null; releaseTab.current?.(); releaseTab.current = null; setReady(false); setStatus(t("Your phone session expired. Enable it again after signing in.")); }
      });
      owned.on("incoming", (call: Call) => { if (current.current || pending.current) { call.reject(); return; } attach(call, true); });
      await owned.register();
      if (!mounted.current) { owned.destroy(); releaseTab.current?.(); return null; }
      setReady(true);
      return owned;
    } catch (error) {
      created?.destroy(); device.current = null; releaseTab.current?.(); releaseTab.current = null;
      if (mounted.current) { setReady(false); setStatus(error instanceof Error ? t(error.message) : t("Could not enable your browser phone. Allow microphone access and try again.")); }
      return null;
    } finally { pending.current = false; if (mounted.current && !current.current) setBusy(false); }
  }

  async function dial(phone: string, subject: Subject | null = null) {
    setExpanded(true);
    if (pending.current || current.current) return;
    const active = device.current ?? await enable();
    if (!active || active.state !== "registered" || pending.current || current.current) return;
    pending.current = true; setBusy(true); setStatus(t("Starting call…"));
    try {
      const prepared = await prepareBrowserCall(phone, subject);
      if ("error" in prepared) throw new Error(prepared.error);
      if (!mounted.current || device.current !== active) return;
      const call = await active.connect({ params: { Call: String(prepared.id) } });
      if (!mounted.current) { call.disconnect(); return; }
      attach(call, false);
    } catch (error) { if (mounted.current) setStatus(error instanceof Error ? t(error.message) : t("The call could not start.")); }
    finally { pending.current = false; if (mounted.current && !current.current) setBusy(false); }
  }

  function disable() {
    device.current?.destroy(); device.current = null; current.current = null; releaseTab.current?.(); releaseTab.current = null;
    setReady(false); setBusy(false); setHasCall(false); setIncoming(false); setStatus(t("Browser phone disabled."));
  }

  return <PhoneContext value={{ dial, busy }}>
    {children}
    <aside className={styles.phone} data-browser-phone data-in-call={busy || incoming || undefined} aria-label={t("Browser phone")}>
      <button type="button" className={styles.toggle} onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>{incoming ? t("Incoming call — answer") : busy ? t("Call in progress") : ready ? `${t("Phone")} · ${t("Ready")}` : t("Browser phone")}</button>
      {expanded && <div className={styles.body}>
        <p role="status" aria-live="polite">{status}</p>
        {!ready && !busy && <button type="button" onClick={() => void enable()}>{t("Enable browser phone")}</button>}
        {!busy && colleagues && colleagues.length > 0 && <section className={styles.staff} aria-labelledby="phone-staff-heading">
          <h2 id="phone-staff-heading">{t("Call a teammate")}</h2>
          <ul>{colleagues.map((person) => <li key={person.id}>
            <button type="button" aria-label={t("Call {name} at {number}", { name: person.name, number: person.display })} onClick={() => void dial(person.phone)}>
              <span>{person.name}</span><span className={styles.line}><PhoneCall size={14} aria-hidden="true" />{person.display}</span>
            </button>
          </li>)}</ul>
        </section>}
        {ready && !busy && <form onSubmit={(event) => { event.preventDefault(); void dial(number); }}>
          <label>{t("Phone number")}<input type="tel" value={number} onChange={(event) => setNumber(event.target.value)} placeholder={t("Number to call")} required maxLength={30} /></label>
          <button type="submit">{t("Call from browser")}</button>
        </form>}
        <div className={styles.controls}>
          {incoming && <><button type="button" onClick={() => { current.current?.accept(); }}>{t("Answer")}</button><button type="button" onClick={() => current.current?.reject()}>{t("Decline")}</button></>}
          {hasCall && !incoming && <><button type="button" onClick={() => { const next = !muted; current.current?.mute(next); setMuted(next); }} aria-pressed={muted}>{muted ? t("Unmute") : t("Mute")}</button><button type="button" onClick={() => current.current?.disconnect()}>{t("End call")}</button></>}
          {ready && !busy && <button type="button" onClick={disable}>{t("Disable phone")}</button>}
        </div>
        {ready && <div className={styles.keypad} aria-label={t("Dial pad")}>{"123456789*0#".split("").map((digit) => <button type="button" key={digit} disabled={incoming} aria-label={t("Dial {digit}", { digit })} onClick={() => { if (current.current) current.current.sendDigits(digit); else setNumber((value) => value + digit); }}>{digit}</button>)}</div>}
        <small>{t("Use your headset or computer microphone. Keep this CRM tab open to receive calls. Customers see the business number.")}</small>
      </div>}
    </aside>
  </PhoneContext>;
}
