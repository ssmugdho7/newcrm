"use client";

import { useEffect, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { Button, buttonClass, Panel } from "@/components/ui";

/** The tab was open during an update, and what it asks for went away with the old version. */
const isOutdated = ({ name, message }: Error) => name === "ChunkLoadError" || name === "UnrecognizedActionError" || /load(ing)? (css )?chunk|dynamically imported module|importing a module script|find server action/i.test(message);

const lastTry = "smart_choice_reloaded_at";
/** Loads the page again, but not twice in a minute: a page that stays broken has to say so. */
function reloadOnce() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(lastTry) ?? 0) < 60_000) return;
    sessionStorage.setItem(lastTry, String(Date.now()));
  } catch {
    return; // Without storage there is no telling whether this is the second time.
  }
  window.location.reload();
}

/** What stands in place of a page that failed. */
export function ErrorScreen({ error, home, children }: { error: Error; /** Where this person starts. */ home: string; children?: ReactNode }) {
  const t = useT();
  const outdated = isOutdated(error);
  useEffect(() => { if (outdated) reloadOnce(); }, [outdated]);
  return <Panel className="empty-state error-state" role="alert">
    <h1>{outdated ? t("The CRM was updated") : t("This page did not load")}</h1>
    <p>{outdated ? t("Load the page again to go on with the new version.") : t("Load it again. If you were saving something, look for it before you type it a second time: it may be there already.")}</p>
    {children}
    <div className="form-actions"><a className={buttonClass()} href={home}>{t("Go to the start page")}</a>
      <Button type="button" variant="primary" onClick={() => window.location.reload()}><RefreshCw size={16} aria-hidden="true" />{t("Load the page again")}</Button></div>
  </Panel>;
}
