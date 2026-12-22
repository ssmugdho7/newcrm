"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { FileText, RotateCcw, Upload, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui";
import { useT } from "@/components/i18n-provider";
import { fileSize, fitsAccept } from "@/lib/files";
import type { T } from "@/lib/i18n";

type Props = {
  name: string;
  label: ReactNode;
  accept?: string;
  hint?: ReactNode;
  /** A message from the server about this field. */
  error?: ReactNode;
  required?: boolean;
  disabled?: boolean;
  multiple?: boolean;
  capture?: "environment" | "user";
  maxFiles?: number;
  /** The most each file may weigh, and the most they may weigh together. */
  maxBytes?: number;
  maxTotalBytes?: number;
  /** Forms empty themselves after an action. While this is true (the save didn't go through) the files stay. */
  keep?: boolean;
  className?: string;
  onFiles?: (files: File[]) => void;
};

const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/** Adds the chosen files to the ones already there, leaving out what this field can't take, and says why. */
function merge(current: File[], added: File[], { accept, multiple, maxFiles, maxBytes, maxTotalBytes }: Props, t: T) {
  const files = multiple ? [...current] : [];
  let problem: string | undefined;
  for (const file of multiple ? added : added.slice(0, 1)) {
    if (files.some((other) => same(other, file))) continue;
    if (!fitsAccept(file, accept)) problem = t("{name} is a type of file that can't be used here.", { name: file.name });
    else if (maxBytes && file.size > maxBytes) problem = t("{name} is {size}. The limit is {limit}.", { name: file.name, size: fileSize(file.size), limit: fileSize(maxBytes) });
    else if (maxFiles && files.length >= maxFiles) problem = t("You can attach up to {count} files.", { count: maxFiles });
    else if (maxTotalBytes && [...files, file].reduce((sum, { size }) => sum + size, 0) > maxTotalBytes) problem = t("{name} doesn't fit. Together the files can be up to {limit}.", { name: file.name, limit: fileSize(maxTotalBytes) });
    else files.push(file);
  }
  // A single field that was given something it can't take keeps the file it had.
  return { files: !multiple && !files.length ? current : files, problem };
}

/** A small picture of an image file, or a page icon for anything else (and for pictures this browser can't show). */
function Thumb({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState(false);
  const picture = file.type.startsWith("image/") && !broken;
  useEffect(() => {
    if (!picture || !image.current) return;
    const url = URL.createObjectURL(file);
    image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, picture]);
  return <span className="file-thumb" aria-hidden="true">{picture
    // eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen file
    ? <img ref={image} alt="" onError={() => setBroken(true)} /> : <FileText size={19} />}</span>;
}

/**
 * Every "attach a file" in the app: click or drop to choose, then each file shows with its size and a × to take
 * it off again. The real file input lies over the drop zone, so forms, required checks and keyboards work as usual.
 */
export function FileField(props: Props) {
  const { name, label, accept, hint, error, required, disabled, multiple, capture, keep, className, onFiles } = props;
  const t = useT();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState<string>();
  const [over, setOver] = useState(false);
  const [said, setSaid] = useState("");

  /** The input holds what the form sends; the list on screen follows it. */
  function put(next: File[]) {
    if (input.current) {
      const transfer = new DataTransfer();
      next.forEach((file) => transfer.items.add(file));
      input.current.files = transfer.files;
    }
    setFiles(next);
    onFiles?.(next);
  }

  function choose(added: File[]) {
    // Closing the file window without choosing empties the field in some browsers: put the files back.
    if (!added.length) return put(files);
    const result = merge(files, added, props, t);
    setProblem(result.problem);
    setSaid(result.files.length === 1 ? t("{name} is attached.", { name: result.files[0].name }) : t("{count} files are attached.", { count: result.files.length }));
    put(result.files);
  }

  function remove(file: File) {
    setProblem(undefined);
    setSaid(t("{name} was removed.", { name: file.name }));
    put(files.filter((other) => other !== file));
    input.current?.focus({ preventScroll: true });
  }

  const latest = useRef({ files, keep, put });
  useLayoutEffect(() => { latest.current = { files, keep, put }; });
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    let timer: ReturnType<typeof setTimeout>;
    // The event comes before the fields are emptied, so look again just after.
    const onReset = () => { timer = setTimeout(() => latest.current.put(latest.current.keep ? latest.current.files : [])); };
    form.addEventListener("reset", onReset);
    return () => { clearTimeout(timer); form.removeEventListener("reset", onReset); };
  }, []);

  return <div className={`field file-field${className ? ` ${className}` : ""}`}>
    <label htmlFor={id}>{label}</label>
    <div className={`file-drop${over ? " over" : ""}${files.length ? " filled" : ""}`} data-disabled={disabled || undefined}
      onDragEnter={() => setOver(true)} onDragOver={() => setOver(true)} onDragLeave={() => setOver(false)} onDrop={() => setOver(false)}>
      <Upload size={17} aria-hidden="true" />
      <span aria-hidden="true"><strong>{!files.length ? multiple ? t("Choose files") : t("Choose a file") : multiple ? t("Add another file") : t("Choose a different file")}</strong>
        <span className="file-drop-or"> {t("or drop it here")}</span></span>
      <input ref={input} id={id} type="file" name={name} accept={accept} required={required} disabled={disabled} multiple={multiple} capture={capture}
        aria-invalid={Boolean(error || problem) || undefined} aria-describedby={`${id}-hint`}
        onChange={(event) => choose(Array.from(event.currentTarget.files ?? []))} />
    </div>
    {files.length > 0 && <ul className="file-list" aria-label={t("Attached files")}>{files.map((file) => <li key={`${file.name}-${file.size}-${file.lastModified}`}>
      <Thumb file={file} />
      <span className="file-name"><strong>{file.name}</strong><small>{fileSize(file.size)}</small></span>
      <IconButton type="button" className="file-remove" disabled={disabled} title={t("Remove")} aria-label={t("Remove {name}", { name: file.name })} onClick={() => remove(file)}><X size={17} aria-hidden="true" /></IconButton>
    </li>)}</ul>}
    <span className="visually-hidden" aria-live="polite">{said}</span>
    {problem && <small className="field-error" role="alert">{problem}</small>}
    <small id={`${id}-hint`} className="field-hint">{hint}</small>
    {error}
  </div>;
}

/** A picture that is already saved, with a × that takes it off when the form is saved. Until then it can be undone. */
export function SavedPicture({ src, name, value = "on", label, wide }: { src: string; name: string; value?: string; label: string; wide?: boolean }) {
  const t = useT();
  const [removed, setRemoved] = useState(false);
  return <div className={`saved-picture${wide ? " wide" : ""}${removed ? " removed" : ""}`}>
    <span className="file-thumb">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small stored picture, not optimisable */}
      <img src={src} alt={label} /></span>
    <span className="file-name"><strong>{label}</strong><small role={removed ? "alert" : undefined}>{removed ? t("Goes away when you save.") : t("Saved")}</small></span>
    {removed ? <Button type="button" size="compact" onClick={() => setRemoved(false)}><RotateCcw size={14} aria-hidden="true" />{t("Undo")}</Button>
      : <IconButton type="button" className="file-remove" title={t("Remove")} aria-label={t("Remove {name}", { name: label })} onClick={() => setRemoved(true)}><X size={17} aria-hidden="true" /></IconButton>}
    {removed && <input type="hidden" name={name} value={value} />}
  </div>;
}
