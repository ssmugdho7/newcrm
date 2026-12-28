"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "@/platform/router";
import type { Access, AddonLink } from "@/components/shell/nav";
import type { Dictionary, Locale } from "@/lib/i18n";
import { askCrm } from "@/lib/ask-crm";
import { findMore, findRecords } from "@/lib/voice-actions";
import { askHelpEvent, helpAnswerEvent, setThemeEvent } from "@/lib/workspace-events";
import type { App } from "./act";
import { lookFor, type Ask, type Figures } from "./answers";
import type { Plan } from "./brain";
import { catalogFor, moduleSettings, pageOf, whereFor } from "./catalog";
import { knowSpanish } from "./labels";
import { knowNames } from "./names";
import { VoiceBar } from "./voice-bar";
import styles from "./voice.module.css";

/** Asks the AI what was meant. Null when it has no answer now: the rules then manage alone. */
const think: App["think"] = async (question) => {
  const response = await askCrm("/voice/think", { body: question, signal: AbortSignal.timeout(11_000) });
  return response.ok ? ((await response.json()) as { data: Plan | null }).data : null;
};

/** The numbers of the last questions. They are asked for while the question is still being said, and once more when it is over. */
const fetched = new Map<string, { at: number; answer: ReturnType<NonNullable<App["figures"]>> }>();
const figures: App["figures"] = (ask: Ask) => {
  const name = lookFor(ask);
  const query = String(new URLSearchParams({ about: ask.about, ...(ask.period ? { period: ask.period } : {}), ...(name ? { name: name.slice(0, 80) } : {}), ...(!ask.id ? {} : ask.about === "contact" ? { kind: ask.kind ?? "customer", id: String(ask.id) } : { customer: String(ask.id) }) }));
  const now = Date.now();
  for (const [key, { at }] of fetched) if (now - at > 15_000) fetched.delete(key);
  const known = fetched.get(query);
  if (known) return known.answer;
  const answer = askCrm(`/voice/answers?${query}`, { signal: AbortSignal.timeout(14_000) }).then(async (response) => {
    if (response.status === 403) return "denied" as const;
    if (!response.ok) throw new Error(`The numbers did not come: ${response.status}`);
    return ((await response.json()) as { data: Figures }).data;
  });
  fetched.set(query, { at: now, answer });
  // A problem is not kept: the next try may work.
  answer.catch(() => fetched.delete(query));
  return answer;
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
export default function VoicePanel({ locale, access, addons, from, onClose }: { locale: Locale; access: Access; addons: AddonLink[]; from: DOMRect | null; onClose: () => void }) {
  const router = useRouter();
  const [spanish, setSpanish] = useState<Dictionary>();
  useEffect(() => {
    // The Spanish names of the less used settings pages. The voice works without waiting for them.
    let here = true;
    import("@/lib/i18n-dictionary").then((module) => { if (here) { setSpanish(module.spanish); knowSpanish(module.spanish); } }, () => undefined);
    return () => { here = false; };
  }, []);
  // Only when an administrator has added a Claude key (Settings → Add-ons and connections).
  const [ai, setAi] = useState(false);
  useEffect(() => {
    const loading = new AbortController();
    const read = <T,>(path: string) => askCrm(path, { signal: loading.signal }).then((response) => (response.ok ? response.json() as Promise<{ data: T }> : null));
    read<{ ai: boolean }>("/voice").then((voice) => setAi(voice?.data.ai === true), () => undefined);
    // The names of the people who work here are written right.
    read<{ name: string }[]>("/staff").then((staff) => knowNames(staff?.data.map(({ name }) => name) ?? []), () => undefined);
    return () => loading.abort();
  }, []);
  const catalog = useMemo(() => catalogFor(access, addons, spanish), [access, addons, spanish]);
  const all = useMemo(() => (access.isAdmin ? undefined : catalogFor({ ...access, isAdmin: true }, addons, spanish)), [access, addons, spanish]);
  const where = useMemo(() => whereFor(catalog, spanish), [catalog, spanish]);
  const app: App = {
    catalog,
    all,
    figures,
    where,
    go: (href) => router.push(href),
    refresh: () => router.refresh(),
    theme: (dark) => window.dispatchEvent(new CustomEvent(setThemeEvent, { detail: dark ? "dark" : "light" })),
    ask,
    helper: () => window.dispatchEvent(new CustomEvent(askHelpEvent, { detail: "" })),
    find: async (q, wide) => {
      const [known, more] = await Promise.all([findRecords(q), wide ? findMore(q).catch(() => []) : []]);
      return [...known, ...more].map((found) => ({ ...found, page: pageOf(found.href, catalog) }));
    },
    settings: async () => moduleSettings(catalog),
    mine: ["/admin/profile"],
    deletes: true,
    ...(ai ? { think } : {}),
  };
  return <VoiceBar app={app} speak={locale} from={from} colours={styles.root} onClose={onClose} />;
}
