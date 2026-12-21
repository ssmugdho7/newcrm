"use client";
import { useEffect, useRef } from "react";

/** Reports that the customer has this document on their screen. `hash` is set on emailed links, absent in the portal. */
export function RecordOpened({ kind, id, hash }: { kind: string; id: number; hash?: string }) {
  const sent = useRef(false);
  useEffect(() => {
    const report = () => {
      if (sent.current || document.visibilityState !== "visible") return;
      sent.current = true;
      fetch("/record-view", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id, hash }), keepalive: true }).catch(() => undefined);
    };
    report();
    document.addEventListener("visibilitychange", report);
    return () => document.removeEventListener("visibilitychange", report);
  }, [kind, id, hash]);
  return null;
}
