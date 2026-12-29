"use client";
import { Component, startTransition, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { RotateCw } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { Moved, navigator, parts, type Part } from "./engine";

/** Only this part has a problem. The page around it goes on working. */
class PartBoundary extends Component<{ id: number; children: ReactNode }, { id: number; failed: boolean }> {
  state = { id: this.props.id, failed: false };
  static getDerivedStateFromError = (error: unknown) => ({ failed: !(error instanceof Moved) });
  static getDerivedStateFromProps = ({ id }: { id: number }, state: { id: number }) => id === state.id ? null : { id, failed: false };
  render() { return this.state.failed ? <NotLoaded /> : this.props.children; }
}

function NotLoaded() {
  const t = useT();
  return <section className="panel part-failed" role="alert"><p>{t("This part could not be loaded.")}</p>
    <button type="button" className="button secondary compact" onClick={() => navigator.refresh()}><RotateCw size={15} aria-hidden="true" />{t("Try again")}</button></section>;
}

/**
 * Where a part of a page goes that arrives after the page (later.tsx). Not with React's Suspense: that keeps a placeholder
 * for at least 300 ms, also when the part is there after 10.
 */
export function LaterPart({ id, children }: { id: number; children: ReactNode }) {
  const [shown, show] = useState<Part | undefined>(() => parts.now(id));
  // Read again after a save: what was there stays until the new one is there.
  const ready = shown?.id === id ? undefined : parts.now(id);
  if (ready) show(ready);
  const there = ready ?? shown;
  useEffect(() => {
    if (there?.id === id) return;
    let wanted = true;
    void parts.of(id).then((part) => { if (wanted) startTransition(() => show(part)); });
    return () => { wanted = false; };
  }, [id, there]);
  useLayoutEffect(() => { if (there) parts.shown(); }, [there]);
  if (!there) return children;
  return <PartBoundary id={there.id}>{there.failed ? <NotLoaded /> : there.content}</PartBoundary>;
}

/** The shape of a panel with a few lines. */
export function PartWaiting({ rows = 3 }: { rows?: number }) {
  return <div className="panel part-waiting" aria-busy="true" data-part-waiting=""><i className="waiting-bar" />{Array.from({ length: rows }, (_, row) => <i key={row} className="waiting-line" />)}</div>;
}
