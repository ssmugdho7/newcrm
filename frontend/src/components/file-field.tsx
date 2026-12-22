"use client";

import { useCallback, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { FileText, X } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { fileSize } from "@/lib/support";

type Picked = { file: File; url: string | null };
type FileFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "onChange" | "value" | "defaultValue" | "children"> & {
  label: ReactNode;
  hint?: ReactNode;
  /** Small pictures beside the file names. Turn off where the page already shows a larger preview. */
  thumbnails?: boolean;
  /** Keep the files when the form resets after an error. Only for forms that go away once they save. */
  keepOnReset?: boolean;
  /** Told whenever the choice changes. Return false to refuse the files; the field is then emptied. */
  onFiles?: (files: File[]) => boolean | void;
  /** Error messages and larger previews, shown under the field. */
  children?: ReactNode;
};

const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/**
 * A file input that lists what was chosen, each with a × to take it off again. It is still an ordinary input, so
 * forms send it as before. With `multiple`, choosing again adds to the list instead of replacing it.
 */
export function FileField({ label, hint, thumbnails = true, keepOnReset = false, onFiles, children, id, multiple, disabled, "aria-describedby": describedBy, ...input }: FileFieldProps) {
  const t = useT();
  const generated = useId();
  const fieldId = id ?? generated;
  const hintId = `${fieldId}-hint`;
  const field = useRef<HTMLInputElement>(null);
  const picked = useRef<Picked[]>([]);
  const [shown, setShown] = useState<Picked[]>([]);
  const [removed, setRemoved] = useState<string>();

  /** Makes the input hold exactly these files, and the list match it. */
  const hold = useCallback((files: File[]) => {
    if (field.current) {
      const transfer = new DataTransfer();
      files.forEach((file) => transfer.items.add(file));
      field.current.files = transfer.files;
    }
    const next = files.map((file) => picked.current.find((item) => item.file === file)
      ?? { file, url: file.type.startsWith("image/") ? URL.createObjectURL(file) : null });
    picked.current.forEach((item) => { if (item.url && !next.includes(item)) URL.revokeObjectURL(item.url); });
    picked.current = next;
    setShown(next);
  }, []);

  const choose = (files: File[]) => {
    hold(onFiles?.(files) === false ? [] : files);
  };

  // A form empties its fields after it is sent: the list follows.
  const reset = useRef(() => {});
  useEffect(() => {
    reset.current = () => {
      const files = picked.current.map(({ file }) => file);
      if (!files.length) return;
      if (keepOnReset) queueMicrotask(() => hold(files)); // the browser clears the input just after this event
      else { hold([]); onFiles?.([]); }
      setRemoved(undefined);
    };
  });
  useEffect(() => {
    const form = field.current?.form;
    const listener = () => reset.current();
    form?.addEventListener("reset", listener);
    return () => form?.removeEventListener("reset", listener);
  }, []);
  useEffect(() => () => { picked.current.forEach(({ url }) => url && URL.revokeObjectURL(url)); }, []);

  return <div className="field file-field">
    <label htmlFor={fieldId}>{label}</label>
    <input {...input} ref={field} id={fieldId} type="file" multiple={multiple} disabled={disabled}
      aria-describedby={[describedBy, hint ? hintId : null].filter(Boolean).join(" ") || undefined}
      onChange={(event) => {
        const chosen = Array.from(event.currentTarget.files ?? []);
        const before = picked.current.map(({ file }) => file);
        setRemoved(undefined);
        // Some browsers empty the field when the file window is cancelled: keep what was there, × takes it off.
        if (!chosen.length) { if (before.length) hold(before); return; }
        choose(multiple ? [...before, ...chosen.filter((file) => !before.some((item) => sameFile(item, file)))] : chosen);
      }} />
    {shown.length > 0 && <ul className="file-list" aria-label={t("Chosen files")}>{shown.map(({ file, url }, index) => <li className="file-chip" key={`${file.name}-${file.size}-${file.lastModified}-${index}`}>
      <span className="file-thumb" aria-hidden="true"><FileText size={17} />
        {/* eslint-disable-next-line @next/next/no-img-element -- a picture still on the person's own device */}
        {thumbnails && url && <img src={url} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}</span>
      <span className="file-name"><span>{file.name}</span><small>{fileSize(file.size)}</small></span>
      <button type="button" className="file-remove" disabled={disabled} title={t("Remove")} aria-label={t("Remove {name}", { name: file.name })}
        onClick={() => { choose(shown.filter((item) => item.file !== file).map((item) => item.file)); setRemoved(file.name); field.current?.focus(); }}>
        <X size={17} aria-hidden="true" /></button>
    </li>)}</ul>}
    <span className="visually-hidden" aria-live="polite">{removed && t("{name} removed", { name: removed })}</span>
    {hint && <small id={hintId} className="field-hint">{hint}</small>}
    {children}
  </div>;
}
