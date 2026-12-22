"use client";

import { useEffect, useImperativeHandle, useRef, useState, useTransition, type Ref } from "react";
import { Code2, ImagePlus } from "lucide-react";
import { applyCommand, commands } from "../knowledge-base/rich-text-editor";
import { uploadContractImage } from "@/lib/agreement-template-actions";
import { htmlToText, scrubHtml, textToHtml } from "@/lib/document-html";
import type { ContentFormat } from "@/lib/agreements";
import { useT } from "@/components/i18n-provider";

/** What the Templates and Insert field tools use to put text where the cursor is. */
export type ContractEditorApi = {
  insertField: (key: string) => void;
  insertTemplate: (content: string, format: ContentFormat, replace: boolean) => void;
  value: () => { content: string; format: ContentFormat };
};

type Props = {
  id: string; label: string; defaultValue?: string; defaultFormat?: ContentFormat; placeholder?: string;
  invalid?: boolean; describedBy?: string; api: Ref<ContractEditorApi>; tools?: React.ReactNode;
};

/**
 * The text of a contract, proposal or template. "Plain text" is a text box; "Formatted" is a
 * rich editor that keeps pasted layout (tables, headings, images) and has an Edit HTML view for
 * pasting a contract's source. The field is always named `content`, with `content_format` beside it.
 */
export function ContractTextEditor({ id, label, defaultValue = "", defaultFormat = "text", placeholder, invalid, describedBy, api, tools }: Props) {
  const t = useT();
  const [format, setFormat] = useState<ContentFormat>(defaultFormat);
  const [html, setHtml] = useState(defaultFormat === "html" ? defaultValue : "");
  const [source, setSource] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [uploading, startUpload] = useTransition();
  const area = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const range = useRef<Range | null>(null);
  const seed = useRef<string | null>(defaultFormat === "html" ? defaultValue : null);

  // Fill the rich editor when it appears: first with the saved text, later with converted text.
  useEffect(() => {
    if (format !== "html" || source !== null || !area.current) return;
    if (seed.current !== null) {
      area.current.innerHTML = scrubHtml(seed.current) || "<p><br></p>";
      seed.current = null;
      setHtml(area.current.innerHTML);
    }
    document.execCommand("defaultParagraphSeparator", false, "p");
  }, [format, source]);

  // Remember where the cursor was in the rich editor, so a dialog can insert there afterwards.
  useEffect(() => {
    const remember = () => {
      const selection = document.getSelection();
      if (selection && selection.rangeCount > 0 && area.current?.contains(selection.anchorNode)) range.current = selection.getRangeAt(0).cloneRange();
    };
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, []);

  const sync = () => setHtml(area.current?.innerHTML ?? "");
  const focusRich = () => {
    const editor = area.current;
    if (!editor) return;
    editor.focus();
    const selection = document.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    if (range.current && editor.contains(range.current.startContainer)) selection.addRange(range.current);
    else { const end = document.createRange(); end.selectNodeContents(editor); end.collapse(false); selection.addRange(end); }
  };
  const exec = (command: string, value?: string) => {
    if (document.activeElement !== area.current) focusRich();
    document.execCommand(command, false, value);
    sync();
  };
  const insertPlain = (text: string, replace: boolean) => {
    const target = box.current;
    if (!target) return;
    target.setRangeText(text, replace ? 0 : target.selectionStart ?? target.value.length, replace ? target.value.length : target.selectionEnd ?? target.value.length, "end");
    target.dispatchEvent(new Event("input", { bubbles: true }));
    target.focus();
  };

  /** Switches between plain and formatted text, converting what is written. */
  const switchTo = (next: ContentFormat, then?: () => void) => {
    if (next === format) { then?.(); return; }
    if (next === "html") {
      seed.current = textToHtml(box.current?.value ?? "");
      setSource(null);
      setFormat("html");
    } else {
      const current = source ?? area.current?.innerHTML ?? html;
      if (htmlToText(current) && !window.confirm(t("Switch to plain text? Formatting, tables and images will be removed."))) return;
      setFormat("text");
      setSource(null);
      setHtml("");
      window.setTimeout(() => { if (box.current) box.current.value = htmlToText(current); }, 0);
    }
    if (then) window.setTimeout(then, 0);
  };

  const showSource = () => {
    if (source === null) { setSource(area.current?.innerHTML ?? html); return; }
    seed.current = source;
    setSource(null);
  };

  useImperativeHandle(api, () => ({
    insertField: (key) => {
      if (format === "text") insertPlain(`{${key}}`, false);
      else if (source !== null) setSource((value) => `${value ?? ""}{${key}}`);
      else exec("insertText", `{${key}}`);
    },
    insertTemplate: (content, templateFormat, replace) => {
      if (templateFormat === "text" && format === "text") { insertPlain(content, replace); return; }
      const asHtml = templateFormat === "html" ? scrubHtml(content) : textToHtml(content);
      switchTo("html", () => {
        if (replace && area.current) { area.current.innerHTML = asHtml || "<p><br></p>"; sync(); return; }
        exec("insertHTML", asHtml);
      });
    },
    value: () => format === "html" ? { content: source ?? area.current?.innerHTML ?? html, format } : { content: box.current?.value ?? "", format },
  }));

  const upload = (file: File | undefined) => {
    if (!file) return;
    const form = new FormData();
    form.set("image", file);
    startUpload(async () => {
      const result = await uploadContractImage(form);
      if (result.url) { setNote(null); exec("insertHTML", `<img src="${result.url}" alt="">`); } else setNote(result.message ?? "The image could not be added.");
      if (picker.current) picker.current.value = "";
    });
  };

  return <div className="field contract-text">
    <div className="contract-text-head">
      <label htmlFor={format === "text" ? id : undefined} id={`${id}-label`}>{label}</label>
      <fieldset className="segmented-choice compact-choice"><legend className="visually-hidden">{t("Text style")}</legend>
        {(["text", "html"] as const).map((value) => <label key={value} className={format === value ? "selected" : ""}>
          <input type="radio" name={`${id}-format`} value={value} checked={format === value} onChange={() => switchTo(value)} />{value === "text" ? t("Plain text") : t("Formatted")}</label>)}
      </fieldset>
    </div>
    {tools}
    <input type="hidden" name="content_format" value={format} />
    {format === "text" ? <textarea ref={box} id={id} name="content" required rows={14} defaultValue={defaultFormat === "text" ? defaultValue : ""} placeholder={placeholder}
      aria-invalid={invalid || undefined} aria-describedby={describedBy} />
      : <div className="rich-text">
        <div className="rich-text-toolbar" role="toolbar" aria-label={t("{label} formatting", { label })}>
          {commands.map((item) => { const { icon: Icon, shortcut } = item; const text = t(item.label); return <button key={text} type="button" className="icon-button" title={shortcut ? `${text} (${shortcut})` : text} aria-label={text}
            disabled={source !== null} onMouseDown={(event) => event.preventDefault()} onClick={() => applyCommand(item, exec, t)}><Icon size={16} aria-hidden="true" /></button>; })}
          <button type="button" className="icon-button" title={t("Insert image")} aria-label={t("Insert image")} disabled={source !== null || uploading}
            onMouseDown={(event) => event.preventDefault()} onClick={() => picker.current?.click()}><ImagePlus size={16} aria-hidden="true" /></button>
          <button type="button" className={source !== null ? "icon-button active" : "icon-button"} title={t("Edit HTML")} aria-label={t("Edit HTML")} aria-pressed={source !== null}
            onMouseDown={(event) => event.preventDefault()} onClick={showSource}><Code2 size={16} aria-hidden="true" /></button>
          <input ref={picker} type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden onChange={(event) => upload(event.target.files?.[0])} />
        </div>
        {source !== null
          ? <textarea className="contract-source" aria-label={t("{label} HTML", { label })} rows={18} value={source} spellCheck={false} onChange={(event) => setSource(event.target.value)} />
          : <div ref={area} id={id} className="rich-text-area agreement-html" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true"
            aria-labelledby={`${id}-label`} aria-invalid={invalid || undefined} aria-describedby={describedBy} tabIndex={0}
            onInput={sync} onBlur={sync}
            onPaste={(event) => {
              // Keep the layout of a pasted contract, without anything that could run in the page.
              const pasted = event.clipboardData.getData("text/html");
              if (!pasted) return;
              event.preventDefault();
              document.execCommand("insertHTML", false, scrubHtml(pasted));
              sync();
            }} />}
        <input type="hidden" name="content" value={source ?? html} />
        {uploading && <p className="field-hint" role="status">{t("Adding the image…")}</p>}
        {note && <p className="field-error" role="alert">{t(note)}</p>}
        <small className="field-hint">{t("Paste a formatted contract, or use Edit HTML to paste its source. Scripts and unsafe styles are removed when you save.")}</small>
      </div>}
  </div>;
}
