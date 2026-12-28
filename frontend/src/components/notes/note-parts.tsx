"use client";

import { useState } from "react";
import { Copy, ExternalLink, Link2Off } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { FormDialog } from "@/components/projects/form-dialog";
import { Button } from "@/components/ui";
import { shareNote } from "@/lib/note-actions";
import { colorChoices, notePriorities, type NoteLabel, type NotePriority } from "@/lib/notes";

const tones: Record<NotePriority, string> = { low: "low", medium: "normal", high: "high", urgent: "urgent" };

export function PriorityPill({ value }: { value: NotePriority }) {
  const t = useT();
  return <span className={`pill priority-${tones[value]}`}>{t(notePriorities[value])}</span>;
}

/** A source or type in the color the company gave it. Its name is translated when it came with the module. */
export function LabelPill({ label }: { label: Pick<NoteLabel, "name" | "color"> }) {
  const t = useT();
  return <span className="note-label"><i style={{ background: label.color }} aria-hidden="true" />{t(label.name)}</span>;
}

export function Swatch({ color }: { color: string }) {
  const t = useT();
  const name = t(colorChoices(color).find(({ hex }) => hex === color)!.name);
  return <span className="note-swatch" role="img" aria-label={name} title={name} style={{ background: color }} />;
}

/** The colors by name, with the chosen one beside them. */
export function ColorSelect({ name, label, start, own, any }: { name: string; label: string; start: string; own: string; /** A first choice that means every color. */ any?: string }) {
  const t = useT();
  const [color, setColor] = useState(start);
  return <label className="field">{label}<span className="note-color"><span className="note-swatch" style={color ? { background: color } : undefined} aria-hidden="true" />
    <select name={name} value={color} onChange={(event) => setColor(event.target.value)}>{any !== undefined && <option value="">{any}</option>}
      {colorChoices(own, start).map((item) => <option key={item.hex} value={item.hex}>{t(item.name)}</option>)}</select></span></label>;
}

/** The private link of a note: made when this opens, copied with a button, and stopped here too. */
export function ShareNote({ id, title, link: start, onClose }: { id: number; title: string; link: string | null; onClose: () => void }) {
  const t = useT();
  const [link, setLink] = useState(start);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const full = link && typeof window !== "undefined" ? `${window.location.origin}${link}` : "";
  const copy = async () => { try { await navigator.clipboard.writeText(full); setSaid(t("Link copied.")); } catch { setSaid(t("Copy the link by hand.")); } };
  const stop = async () => { setBusy(true); const result = await shareNote(id, false); setBusy(false); setSaid(t(result.message ?? "The link no longer works.")); if (result.saved) setLink(null); };
  return <FormDialog title={t("Share “{title}”", { title })} submit={link ? t("Done") : t("Create the link")} onClose={onClose}
    action={async () => { if (link) return { saved: true }; const result = await shareNote(id, true); if (!result.saved || !result.link) return { message: result.message ?? "The link could not be changed. Try again." }; setLink(result.link); setSaid(""); return {}; }}>
    <p>{t("Whoever has this link can read the note without signing in. They see its title and text, not its files and nothing else of the CRM.")}</p>
    {link && <><label className="field">{t("Link")}<input readOnly value={full} onFocus={(event) => event.target.select()} /></label>
      <p className="heading-actions"><Button type="button" size="compact" onClick={copy}><Copy size={14} aria-hidden="true" />{t("Copy link")}</Button>
        <a className="button secondary compact" href={link} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden="true" />{t("Open")}</a>
        <Button type="button" size="compact" variant="ghost" className="danger-text" disabled={busy} onClick={stop}><Link2Off size={14} aria-hidden="true" />{t("Stop sharing")}</Button></p></>}
    {said && <p className="muted" role="status">{said}</p>}
  </FormDialog>;
}
