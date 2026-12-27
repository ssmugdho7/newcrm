"use client";

import { lazy, Suspense, useEffect, useMemo, useState, type ComponentProps, type ComponentType } from "react";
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
  return <section role="alertdialog" aria-label={t("Voice commands")} className={styles.bar} onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
    <div className={styles.row}><p className={styles.words}>{t("The CRM was updated. Reload the page to use voice.")}</p>
      <button type="button" className={styles.small} onClick={() => window.location.reload()}>{t("Reload")}</button></div>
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

/** The microphone button on every staff page (Alt+V), and the bar it opens. */
export function Voice({ locale, isAdmin, permissions, addons }: { locale: Locale; isAdmin: boolean; permissions: Permission[]; addons: AddonLink[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const access = useMemo(() => ({ isAdmin, permissions }), [isAdmin, permissions]);

  useEffect(loadStaffRules, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.code !== "KeyV") return;
      event.preventDefault();
      setOpen((value) => !value && !onCall());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => { if (onCall()) setOpen(false); }, 300);
    return () => window.clearInterval(timer);
  }, [open]);

  return <div className={styles.root}>
    {open ? <Suspense fallback={null}><Panel locale={locale} access={access} addons={addons} onClose={() => setOpen(false)} /></Suspense>
      : <button type="button" data-voice="" className={styles.launcher} onClick={() => { unlockVoice(); setOpen(!onCall()); }} onPointerEnter={() => void load().catch(() => undefined)} aria-label={t("Speak a command")} title={t("Speak a command (Alt+V)")}>
        <Mic size={21} aria-hidden="true" /></button>}
  </div>;
}
