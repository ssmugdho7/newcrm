"use client";

import { useState, useTransition } from "react";
import Link from "@/platform/link";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { saveDashboardLayout } from "@/lib/dashboard-actions";
import type { DashboardLayout, DashboardWidget } from "@/lib/crm";
import { useT } from "@/components/i18n-provider";

/**
 * Pick which overview widgets show and in what order. The list is compact so the whole thing fits on screen while
 * dragging (the old CRM made you drag full-size widgets down a long page). Arrows and checkboxes do the same without a mouse.
 */
export function DashboardCustomizer({ layout }: { layout: DashboardLayout }) {
  const t = useT();
  const [order, setOrder] = useState(layout.order);
  const [hidden, setHidden] = useState(layout.hidden);
  const [dragging, setDragging] = useState<DashboardWidget | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, startTransition] = useTransition();

  function moveBefore(key: DashboardWidget, before: DashboardWidget | null) {
    if (key === before) return;
    const rest = order.filter((item) => item !== key);
    const at = before === null ? rest.length : rest.indexOf(before);
    setOrder([...rest.slice(0, at), key, ...rest.slice(at)]);
    setMessage(null);
  }

  function nudge(key: DashboardWidget, step: -1 | 1) {
    const at = order.indexOf(key);
    const next = [...order];
    const swap = at + step;
    if (swap < 0 || swap >= next.length) return;
    [next[at], next[swap]] = [next[swap], next[at]];
    setOrder(next);
    setMessage(null);
  }

  function save(reset: boolean) {
    startTransition(async () => {
      const result = await saveDashboardLayout(reset ? [] : order, reset ? [] : hidden);
      if (result.order && result.hidden) {
        setOrder(result.order);
        setHidden(result.hidden);
      }
      setMessage(result.saved ? { tone: "success", text: t(result.message ?? "Saved.") } : { tone: "error", text: t(result.message ?? "That didn't save.") });
    });
  }

  return <Panel className="dashboard-customize" aria-labelledby="customize-heading">
    <div className="panel-heading"><div><h2 id="customize-heading">{t("Customize your overview")}</h2>
      <p>{t("Tick what you want to see and drag to change the order. Only you see this layout.")}</p></div></div>
    <ol className="widget-picker" onDragOver={(event) => { if (dragging) event.preventDefault(); }}
      onDrop={(event) => { event.preventDefault(); if (dragging) moveBefore(dragging, null); setDragging(null); }}>
      {order.map((key, at) => {
        const label = layout.labels[key] ?? key;
        const shown = !hidden.includes(key);
        return <li key={key} className={`widget-pick${dragging === key ? " is-dragging" : ""}${shown ? "" : " is-hidden"}`} draggable
          onDragStart={(event) => { setDragging(key); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", key); }}
          onDragEnd={() => setDragging(null)}
          onDragOver={(event) => { if (dragging) event.preventDefault(); }}
          onDrop={(event) => { event.preventDefault(); event.stopPropagation(); if (dragging) moveBefore(dragging, key); setDragging(null); }}>
          <GripVertical size={16} className="widget-grip" aria-hidden="true" />
          <label className="widget-show"><input type="checkbox" name="widget" value={key} checked={shown}
            onChange={(event) => { setHidden(event.target.checked ? hidden.filter((item) => item !== key) : [...hidden, key]); setMessage(null); }} />{label}</label>
          <span className="todo-icons">
            <button type="button" className="icon-button" onClick={() => nudge(key, -1)} disabled={at === 0} aria-label={t("Move {label} up", { label })}><ArrowUp size={15} aria-hidden="true" /></button>
            <button type="button" className="icon-button" onClick={() => nudge(key, 1)} disabled={at === order.length - 1} aria-label={t("Move {label} down", { label })}><ArrowDown size={15} aria-hidden="true" /></button>
          </span>
        </li>;
      })}
    </ol>
    {message && <p className={`notice ${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
    <div className="form-actions customize-actions">
      <Button variant="primary" disabled={busy} onClick={() => save(false)}>{busy ? t("Saving…") : t("Save layout")}</Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={() => save(true)}>{t("Reset to standard")}</Button>
      <Link className={buttonClass({ variant: "ghost" })} href="/admin">{t("Done")}</Link>
    </div>
  </Panel>;
}
