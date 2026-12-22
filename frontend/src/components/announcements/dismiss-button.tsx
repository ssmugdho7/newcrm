"use client";

import { useState, useTransition } from "react";
import { X } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { dismissAnnouncement } from "@/lib/announcement-actions";
import { useT } from "@/components/i18n-provider";

/** Hides an announcement for the person signed in. It stays readable on the announcements page. */
export function DismissButton({ id, name, compact = false }: { id: number; name: string; compact?: boolean }) {
  const [pending, start] = useTransition();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  return <span className="announcement-dismiss">
    <button type="button" className={compact ? "icon-button" : buttonClass({ size: "compact" })} disabled={pending} aria-label={t("Dismiss “{name}”", { name })} title={t("Dismiss")}
      onClick={() => start(async () => { const result = await dismissAnnouncement(id); setError(result.saved ? null : result.message ?? "Try again."); })}>
      <X size={16} aria-hidden="true" />{compact ? null : pending ? t("Dismissing…") : t("Dismiss")}
    </button>
    {error && <small className="field-error" role="alert">{t(error)}</small>}
  </span>;
}
