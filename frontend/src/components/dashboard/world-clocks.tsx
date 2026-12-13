"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Clock, Plus, X } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { saveWorldClocks } from "@/lib/dashboard-actions";

const MAX = 6;
const city = (zone: string) => zone === "UTC" ? "UTC" : (zone.split("/").pop() ?? zone).replaceAll("_", " ");
const region = (zone: string) => zone.includes("/") ? zone.split("/")[0].replaceAll("_", " ") : "";

/** Minutes the zone is ahead of the viewer's own clock, so the card can say "+10 h" and "Tomorrow". */
function offsetMinutes(zone: string, now: Date) {
  const parts = (timeZone: string) => {
    const values = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(now).map((part) => [part.type, part.value]));
    return Date.UTC(+values.year, +values.month - 1, +values.day, +values.hour, +values.minute) / 60000;
  };
  return parts(zone) - parts(Intl.DateTimeFormat().resolvedOptions().timeZone);
}

function dayWord(zone: string, now: Date) {
  const day = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
  const here = day(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const there = day(zone);
  return there === here ? "Today" : there > here ? "Tomorrow" : "Yesterday";
}

/**
 * A row of clocks for the cities the person works with (legacy bottom-bar clocks). Times tick in the browser;
 * the list of cities is saved on the person's account.
 */
export function WorldClocksWidget({ zones: initial }: { zones: string[] }) {
  const [zones, setZones] = useState(initial);
  const [now, setNow] = useState<Date | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, startTransition] = useTransition();
  const all = useMemo(() => typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : zones, [zones]);

  useEffect(() => {
    // Rendered on the server without a time, then ticks every 20 seconds in the browser.
    const tick = () => setNow(new Date());
    tick();
    const timer = window.setInterval(tick, 20000);
    return () => window.clearInterval(timer);
  }, []);

  function save(next: string[]) {
    startTransition(async () => {
      const result = await saveWorldClocks(next);
      if (result.saved && result.zones) {
        setZones(result.zones);
        setDraft(result.zones);
        setEditing(false);
      }
      setMessage({ tone: result.saved ? "success" : "error", text: result.message ?? "" });
    });
  }

  return <Panel className="dash-widget" aria-label="World clocks">
    <div className="panel-heading widget-head">
      <div><h2><Clock size={18} aria-hidden="true" /> World clocks</h2><p>{editing ? `Pick up to ${MAX} cities.` : "The time where your team and customers are."}</p></div>
      {!editing && <Button size="compact" onClick={() => { setDraft(zones); setEditing(true); setMessage(null); }}>Change cities</Button>}
    </div>
    {editing ? <div className="clock-editor">
      <ol className="clock-picks">{draft.map((zone, index) => <li key={`${zone}-${index}`}>
        <label className="field compact-field"><span className="visually-hidden">City {index + 1}</span>
          <select name="zone" value={zone} onChange={(event) => setDraft(draft.map((item, at) => at === index ? event.target.value : item))}>
            {all.map((option) => <option key={option} value={option}>{option.replaceAll("_", " ")}</option>)}
          </select></label>
        <button type="button" className="icon-button" onClick={() => setDraft(draft.filter((_, at) => at !== index))} aria-label={`Remove ${city(zone)}`}><X size={16} aria-hidden="true" /></button>
      </li>)}</ol>
      {draft.length < MAX && <Button size="compact" variant="ghost" onClick={() => setDraft([...draft, Intl.DateTimeFormat().resolvedOptions().timeZone])}><Plus size={15} aria-hidden="true" /> Add a city</Button>}
      {message?.tone === "error" && <p className="notice error" role="alert">{message.text}</p>}
      <div className="form-actions customize-actions">
        <Button variant="primary" disabled={busy || new Set(draft).size !== draft.length} onClick={() => save(draft)}>{busy ? "Saving…" : "Save clocks"}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => save([])}>Use the standard clocks</Button>
        <Button variant="ghost" disabled={busy} onClick={() => { setEditing(false); setMessage(null); }}>Cancel</Button>
      </div>
      {new Set(draft).size !== draft.length && <p className="field-hint">Each city can only be listed once.</p>}
    </div> : <ul className="world-clocks">{zones.map((zone) => {
      const ahead = now ? offsetMinutes(zone, now) : 0;
      return <li key={zone}>
        <span className="clock-city">{city(zone)}<small>{region(zone)}</small></span>
        <strong className="clock-time" suppressHydrationWarning>{now ? new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(now) : "–:–"}</strong>
        <small className="clock-note" suppressHydrationWarning>{now ? `${dayWord(zone, now)}${ahead ? `, ${ahead > 0 ? "+" : "−"}${Math.abs(ahead) % 60 ? `${Math.floor(Math.abs(ahead) / 60)}:${String(Math.abs(ahead) % 60).padStart(2, "0")}` : Math.abs(ahead) / 60} h` : ""}` : ""}</small>
      </li>;
    })}</ul>}
    {message?.tone === "success" && !editing && <p className="visually-hidden" role="status">{message.text}</p>}
  </Panel>;
}
