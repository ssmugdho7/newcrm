"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Access, AddonLink } from "@/components/shell/nav";
import type { Dictionary, Locale } from "@/lib/i18n";
import { findRecords } from "@/lib/voice-actions";
import { askHelpEvent, helpAnswerEvent, setThemeEvent } from "@/lib/workspace-events";
import type { App } from "./act";
import type { Plan } from "./brain";
import { catalogFor } from "./catalog";
import { knowNames } from "./names";
import { VoiceBar } from "./voice-bar";

/** Asks the AI what was meant. Null when it has no answer now: the rules then manage alone. */
const think: App["think"] = async (question) => {
  const response = await fetch("/voice-think", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(question), signal: AbortSignal.timeout(11_000) });
  return response.ok ? ((await response.json()) as { data: Plan | null }).data : null;
};

/** Asks the help chat, and waits for its answer. */
const ask: App["ask"] = (question) => new Promise((resolve) => {
  const done = (answer: string) => {
    window.clearTimeout(timer);
    window.removeEventListener(helpAnswerEvent, heard);
    resolve(answer);
  };
  const heard = (event: Event) => done(String((event as CustomEvent).detail));
  const timer = window.setTimeout(() => done(""), 60_000);
  window.addEventListener(helpAnswerEvent, heard);
  window.dispatchEvent(new CustomEvent(askHelpEvent, { detail: question }));
});

/** Connects the voice to this CRM: its pages, search, theme and help chat. */
export default function VoicePanel({ locale, access, addons, onClose }: { locale: Locale; access: Access; addons: AddonLink[]; onClose: () => void }) {
  const router = useRouter();
  const [spanish, setSpanish] = useState<Dictionary>();
  useEffect(() => {
    // The Spanish names of the less used settings pages. The voice works without waiting for them.
    let here = true;
    import("@/lib/i18n-dictionary").then((module) => { if (here) setSpanish(module.spanish); }, () => undefined);
    return () => { here = false; };
  }, []);
  // Only when an administrator has added a Claude key (Settings → Add-ons and connections).
  const [ai, setAi] = useState(false);
  useEffect(() => {
    const loading = new AbortController();
    fetch("/voice-think", { signal: loading.signal, cache: "no-store" }).then((response) => response.json()).then(({ data }: { data?: { ai?: boolean; names?: string[] } | null }) => {
      setAi(Boolean(data?.ai));
      knowNames(data?.names ?? []);
    }, () => undefined);
    return () => loading.abort();
  }, []);
  const catalog = useMemo(() => catalogFor(access, addons, spanish), [access, addons, spanish]);
  const all = useMemo(() => (access.isAdmin ? undefined : catalogFor({ ...access, isAdmin: true }, addons, spanish)), [access, addons, spanish]);
  const app: App = {
    catalog,
    all,
    go: (href) => router.push(href),
    refresh: () => router.refresh(),
    theme: (dark) => window.dispatchEvent(new CustomEvent(setThemeEvent, { detail: dark ? "dark" : "light" })),
    ask,
    find: findRecords,
    ...(ai ? { think } : {}),
  };
  return <VoiceBar app={app} speak={locale} onClose={onClose} />;
}
