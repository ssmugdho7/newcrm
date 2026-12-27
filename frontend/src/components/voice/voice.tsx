"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentType, type RefObject } from "react";
import { Mic } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import type { AddonLink } from "@/components/shell/nav";
import type { Permission } from "@/lib/crm";
import type { Locale } from "@/lib/i18n";
import type VoicePanel from "./voice-panel";
import styles from "./voice.module.css";

type PanelProps = ComponentProps<typeof VoicePanel>;
/** The ears, the words and the hands load on the first press of the microphone. */
const load = () => import("./voice-panel");
const Panel = lazy(() => load().then((module) => ({ default: module.default as ComponentType<PanelProps> })).catch(() => ({ default: Updated })));

/** After an update of the CRM the old files are gone; a reload brings the new ones. The person decides when: they may be typing. */
function Updated({ onClose }: PanelProps) {
  const t = useT();
  return <section role="alertdialog" aria-label={t("Voice commands")} className={styles.updated} onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
    <p>{t("The CRM was updated. Reload the page to use voice.")}</p>
    <button type="button" onClick={() => window.location.reload()}>{t("Reload")}</button>
  </section>;
}

/** A phone call in the browser needs the microphone. */
const onCall = () => document.querySelector("[data-browser-phone][data-in-call]") !== null;

/** iPhones let a page speak only after it did so once in a tap. */
function unlockVoice() {
  if (!("speechSynthesis" in window)) return;
  const first = new SpeechSynthesisUtterance(" ");
  first.volume = 0;
  window.speechSynthesis.speak(first);
}

const loadedKey = "voice-page-loaded";
type Rules = { allowsFeature: (name: string) => boolean };
/**
 * A browser keeps the rules of the page it loaded first, and only staff pages allow the microphone. Whoever walked in
 * from another page (back from a customer's portal, for example) gets this page loaded once more, before they type anything.
 */
function loadStaffRules() {
  const rules = (document as unknown as { featurePolicy?: Rules }).featurePolicy;
  try {
    if (!rules || rules.allowsFeature("microphone")) return window.sessionStorage.removeItem(loadedKey);
    if (window.sessionStorage.getItem(loadedKey)) return;
    window.sessionStorage.setItem(loadedKey, "1");
    window.location.reload();
  } catch { /* no storage: the bar still takes typed commands */ }
}

/** A small ball of light. The large one comes out of it. */
function Launcher({ button, waiting, onPress }: { button?: RefObject<HTMLButtonElement | null>; waiting?: boolean; onPress?: () => void }) {
  const t = useT();
  return <button ref={button} type="button" data-voice="" data-waiting={waiting || undefined} className={styles.launcher} onClick={onPress} onPointerEnter={() => void load().catch(() => undefined)} aria-busy={waiting} aria-label={t("Speak a command")} title={t("Speak a command (Alt+V)")}>
    <Mic size={20} aria-hidden="true" /></button>;
}

/** The microphone button on every staff page (Alt+V), and the voice it opens. */
export function Voice({ locale, isAdmin, permissions, addons }: { locale: Locale; isAdmin: boolean; permissions: Permission[]; addons: AddonLink[] }) {
  /** Where the button was when it was pressed. */
  const [open, setOpen] = useState<{ from: DOMRect | null } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const access = useMemo(() => ({ isAdmin, permissions }), [isAdmin, permissions]);
  const start = useCallback(() => setOpen(onCall() ? null : { from: button.current?.getBoundingClientRect() ?? null }), []);
  const close = useCallback(() => setOpen(null), []);

  useEffect(loadStaffRules, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.code !== "KeyV") return;
      event.preventDefault();
      if (open) close();
      else start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, start, close]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => { if (onCall()) close(); }, 300);
    return () => window.clearInterval(timer);
  }, [open, close]);

  return <div className={styles.root}>
    {open ? <Suspense fallback={<Launcher waiting />}><Panel locale={locale} access={access} addons={addons} from={open.from} onClose={close} /></Suspense>
      : <Launcher button={button} onPress={() => { unlockVoice(); start(); }} />}
  </div>;
}
