"use client";
import { useActionState, useState } from "react";
import { Car, CheckCircle2, MapPinned } from "lucide-react";
import { Button } from "@/components/ui";
import { postCrewUpdate, type FollowUpState } from "@/lib/follow-up-actions";

const etaChoices = [10, 15, 20, 30, 45, 60, 90];

/** The "On my way", "Arrived" and "Job done" buttons on one visit. */
export function CrewUpdateButtons({ id, notifyClient, lastKind }: { id: number; notifyClient: boolean; lastKind: string | null }) {
  const [state, action, pending] = useActionState<FollowUpState, FormData>(postCrewUpdate.bind(null, id), {});
  const [open, setOpen] = useState<"on_the_way" | "finished" | null>(null);
  // Close the open form once its update has gone through.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state.saved) setOpen(null);
  }
  const tells = notifyClient ? " The customer gets an email." : "";

  return <div className="crew-actions">
    {open === null && <div className="crew-buttons">
      <Button type="button" variant={lastKind === null ? "primary" : "secondary"} onClick={() => setOpen("on_the_way")}><Car size={16} aria-hidden="true" />On my way</Button>
      <form action={action}><input type="hidden" name="kind" value="arrived" />
        <Button variant={lastKind === "on_the_way" ? "primary" : "secondary"} disabled={pending}><MapPinned size={16} aria-hidden="true" />Arrived</Button></form>
      <Button type="button" variant={lastKind === "arrived" ? "primary" : "secondary"} onClick={() => setOpen("finished")}><CheckCircle2 size={16} aria-hidden="true" />Job done</Button>
    </div>}
    {open === "on_the_way" && <form action={action} className="crew-form">
      <input type="hidden" name="kind" value="on_the_way" />
      <label className="field">About how long until you get there?<select name="eta_minutes" defaultValue="20" required>
        {etaChoices.map((minutes) => <option key={minutes} value={minutes}>{minutes < 60 ? `${minutes} minutes` : minutes === 60 ? "1 hour" : "1 hour 30 minutes"}</option>)}
      </select></label>
      <label className="field">Note (optional)<input name="note" maxLength={500} placeholder="Stopping for materials first" /></label>
      <small className="field-hint">Your team sees this.{tells}</small>
      <div className="form-actions"><Button type="button" onClick={() => setOpen(null)}>Cancel</Button><Button variant="primary" disabled={pending}>Send</Button></div>
    </form>}
    {open === "finished" && <form action={action} className="crew-form">
      <input type="hidden" name="kind" value="finished" />
      <label className="field">What got done? (optional)<textarea name="note" rows={2} maxLength={500} placeholder="Gutters installed, downspouts cleared" /></label>
      <small className="field-hint">This marks the visit completed.</small>
      <div className="form-actions"><Button type="button" onClick={() => setOpen(null)}>Cancel</Button><Button variant="primary" disabled={pending}>Mark done</Button></div>
    </form>}
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    {state.saved && !state.message && <p className="notice success" role="status">Update sent.</p>}
  </div>;
}
