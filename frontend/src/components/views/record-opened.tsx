"use client";
import { useEffect, useRef } from "react";
import { askCrm } from "@/lib/ask-crm";
import type { User } from "@/lib/crm";

/** Staff who check a customer's link don't count. */
async function report(kind: string, id: number, hash?: string) {
  if (hash) {
    const viewer = await askCrm("/auth/me").then((response) => (response.ok ? response.json() as Promise<{ data: User }> : null));
    if (viewer && viewer.data.role !== "customer") return;
  }
  await askCrm(hash ? `/public/record-views/${kind}/${id}/${hash}` : `/portal/record-views/${kind}/${id}`, { method: "POST", keepalive: true });
}

/** Reports that the customer has this document on their screen. `hash` is set on emailed links, absent in the portal. */
export function RecordOpened({ kind, id, hash }: { kind: string; id: number; hash?: string }) {
  const sent = useRef(false);
  useEffect(() => {
    const seen = () => {
      if (sent.current || document.visibilityState !== "visible") return;
      sent.current = true;
      report(kind, id, hash).catch(() => undefined);
    };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [kind, id, hash]);
  return null;
}
