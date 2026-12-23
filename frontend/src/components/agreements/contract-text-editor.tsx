"use client";

import { useEffect, useImperativeHandle, useRef, useState, useTransition, type Ref } from "react";
import { Code2, ImagePlus, Video } from "lucide-react";
import { EditorToolbar, type TableChange } from "./editor-toolbar";
import { uploadContractImage } from "@/lib/agreement-template-actions";
import { hideFields, htmlToText, refreshFields, scrubHtml, showFields, textToHtml, videoEmbed, type FieldTexts } from "@/lib/document-html";
import type { ContentFormat, LiveFields } from "@/lib/agreements";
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
  /** What each field says right now. With it, formatted text shows the real names and amounts instead of {names}. */
  live?: LiveFields;
  /** Called after every change, so the form knows it has something to save. */
  onChange?: () => void;
  required?: boolean;
};

/** Commands whose result is only kept as a style. The others give plain tags such as <u>, which the API keeps. */
const styled = ["foreColor", "hiliteColor", "fontName"];

/**
 * The text of a contract, proposal or template. "Plain text" is a text box; "Formatted" is a
 * rich editor that keeps pasted layout (tables, headings, images) and has an Edit HTML view for
 * pasting a contract's source. With `live`, fields show what they will say. The field is always named `content`, with `content_format` beside it.
 */
export function ContractTextEditor({ id, label, defaultValue = "", defaultFormat = "text", placeholder, invalid, describedBy, api, tools, live, onChange, required = true }: Props) {
  const t = useT();
  const texts: FieldTexts = { empty: (name) => t("{name}: empty", { name }), initials: t("Initials, filled in when the customer signs"), unknown: t("This field doesn't exist. The customer would see it like this.") };
  const [format, setFormat] = useState<ContentFormat>(defaultFormat);
  const [html, setHtml] = useState(defaultFormat === "html" ? defaultValue : "");
  /** What the plain box starts with each time it appears. It is never written to afterwards, so nothing typed is lost. */
  const [plain, setPlain] = useState(defaultFormat === "text" ? defaultValue : "");
  const [source, setSource] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [uploading, startUpload] = useTransition();
  const area = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const sourceBox = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const range = useRef<Range | null>(null);
  const seed = useRef<string | null>(defaultFormat === "html" ? defaultValue : null);

  /** What is in the box, ready to save: every field is its {name}. */
  const written = () => area.current ? hideFields(area.current) : html;
  const shown = (text: string) => live ? showFields(text, live, texts) : text;

  // Fill the rich editor when it appears: first with the saved text, later with converted text.
  useEffect(() => {
    if (format !== "html" || source !== null || !area.current) return;
    if (seed.current !== null) {
      area.current.innerHTML = shown(scrubHtml(seed.current)) || "<p><br></p>";
      setHtml(seed.current);
      seed.current = null;
    }
    document.execCommand("defaultParagraphSeparator", false, "p");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fields are brought up to date by the effect below
  }, [format, source]);

  useEffect(() => {
    if (live && area.current) refreshFields(area.current, live, texts);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the wording only changes with the language
  }, [live, format, source]);

  // Remember where the cursor was in the rich editor, so a dialog can insert there afterwards.
  useEffect(() => {
    const remember = () => {
      const selection = document.getSelection();
      if (selection && selection.rangeCount > 0 && area.current?.contains(selection.anchorNode)) range.current = selection.getRangeAt(0).cloneRange();
    };
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, []);

  const sync = () => { setHtml(written()); onChange?.(); };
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
    document.execCommand("styleWithCSS", false, String(styled.includes(command)));
    document.execCommand(command, false, value);
    sync();
  };
  /** Browsers only know sizes 1 to 7, so the largest marks the place and becomes real points. */
  const setSize = (points: number) => {
    if (!points) return;
    exec("fontSize", "7");
    area.current?.querySelectorAll('font[size="7"]').forEach((font) => {
      const span = document.createElement("span");
      span.style.fontSize = `${points}pt`;
      span.append(...font.childNodes);
      font.replaceWith(span);
    });
    sync();
  };
  const changeTable = (change: TableChange) => {
    if (typeof change === "object") {
      const [rows, columns] = change.insert;
      const row = `<tr>${"<td><br></td>".repeat(columns)}</tr>`;
      exec("insertHTML", `<table border="1" style="width: 100%"><tbody>${row.repeat(rows)}</tbody></table><p><br></p>`);
      return;
    }
    const at = range.current?.startContainer;
    const cell = (at instanceof Element ? at : at?.parentElement)?.closest<HTMLTableCellElement>("td, th");
    const row = cell?.closest("tr"), table = cell?.closest("table");
    if (!cell || !row || !table || !area.current?.contains(table)) { setNote("Click inside a table first."); return; }
    setNote(null);
    const column = cell.cellIndex;
    const blank = (from: Element) => { const next = from.cloneNode(false) as HTMLElement; next.innerHTML = "<br>"; return next; };
    if (change === "row") { const next = row.cloneNode(false) as HTMLElement; next.append(...[...row.cells].map(blank)); row.after(next); }
    else if (change === "column") for (const each of table.rows) { const beside = each.cells[Math.min(column, each.cells.length - 1)]; beside?.after(blank(beside)); }
    else if (change === "delete-row") row.remove();
    else if (change === "delete-column") for (const each of [...table.rows]) each.cells[column]?.remove();
    if (change === "delete-table" || !table.querySelector("td, th")) table.remove();
    sync();
  };
  const insertPlain = (text: string, replace: boolean) => {
    const target = box.current;
    if (!target) return;
    target.setRangeText(text, replace ? 0 : target.selectionStart ?? target.value.length, replace ? target.value.length : target.selectionEnd ?? target.value.length, "end");
    target.dispatchEvent(new Event("input", { bubbles: true }));
    target.focus();
  };

  /** The same while Edit HTML is open: at its cursor, or instead of everything. */
  const insertSource = (text: string, replace: boolean) => {
    const target = sourceBox.current;
    const now = source ?? "", from = replace ? 0 : target?.selectionStart ?? now.length, to = replace ? now.length : target?.selectionEnd ?? now.length;
    setSource(now.slice(0, from) + text + now.slice(to));
    onChange?.();
    window.setTimeout(() => { target?.focus(); target?.setSelectionRange(from + text.length, from + text.length); }, 0);
  };

  /** Switches between plain and formatted text, converting what is written. */
  const switchTo = (next: ContentFormat, then?: () => void) => {
    if (next === format) { then?.(); return; }
    if (next === "html") {
      seed.current = textToHtml(box.current?.value ?? "");
      setSource(null);
      setFormat("html");
    } else {
      const current = source ?? written();
      if (htmlToText(current) && !window.confirm(t("Switch to plain text? Formatting, tables and images will be removed."))) return;
      setPlain(htmlToText(current));
      setFormat("text");
      setSource(null);
      setHtml("");
    }
    if (then) window.setTimeout(then, 0);
  };

  const showSource = () => {
    if (source === null) { setSource(written()); return; }
    seed.current = source;
    setSource(null);
  };

  useImperativeHandle(api, () => ({
    insertField: (key) => {
      if (format === "text") insertPlain(`{${key}}`, false);
      else if (source !== null) insertSource(`{${key}}`, false);
      else if (live) exec("insertHTML", `${shown(`{${key}}`)}\u200B`);
      else exec("insertText", `{${key}}`);
    },
    insertTemplate: (content, templateFormat, replace) => {
      if (templateFormat === "text" && format === "text") { insertPlain(content, replace); return; }
      const asHtml = templateFormat === "html" ? scrubHtml(content) : textToHtml(content);
      if (source !== null) { insertSource(asHtml, replace); return; }
      switchTo("html", () => {
        if (replace && area.current) { area.current.innerHTML = shown(asHtml) || "<p><br></p>"; sync(); return; }
        exec("insertHTML", shown(asHtml));
      });
    },
    value: () => format === "html" ? { content: source ?? written(), format } : { content: box.current?.value ?? "", format },
  }));

  const addVideo = () => {
    const address = window.prompt(t("Paste the address of a YouTube or Vimeo video"));
    if (!address?.trim()) return;
    const embed = videoEmbed(address);
    if (!embed) { setNote("Use the address of a YouTube or Vimeo video."); return; }
    setNote(null);
    exec("insertHTML", `${scrubHtml(`<iframe src="${embed}"></iframe>`)}<p><br></p>`);
  };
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
    {format === "text" ? <textarea ref={box} id={id} name="content" required={required} rows={18} onInput={onChange} defaultValue={plain} placeholder={placeholder}
      aria-invalid={invalid || undefined} aria-describedby={describedBy} />
      : <div className="rich-text">
        <EditorToolbar label={label} disabled={source !== null} exec={exec} size={setSize} table={changeTable}>
          <button type="button" className="icon-button" title={t("Insert image")} aria-label={t("Insert image")} disabled={source !== null || uploading}
            onMouseDown={(event) => event.preventDefault()} onClick={() => picker.current?.click()}><ImagePlus size={16} aria-hidden="true" /></button>
          <button type="button" className="icon-button" title={t("Insert video")} aria-label={t("Insert video")} disabled={source !== null}
            onMouseDown={(event) => event.preventDefault()} onClick={addVideo}><Video size={16} aria-hidden="true" /></button>
          <button type="button" className={source !== null ? "icon-button active" : "icon-button"} title={t("Edit HTML")} aria-label={t("Edit HTML")} aria-pressed={source !== null}
            onMouseDown={(event) => event.preventDefault()} onClick={showSource}><Code2 size={16} aria-hidden="true" /></button>
          <input ref={picker} type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden onChange={(event) => { event.stopPropagation(); upload(event.target.files?.[0]); }} />
        </EditorToolbar>
        {source !== null
          ? <textarea ref={sourceBox} className="contract-source" aria-label={t("{label} HTML", { label })} rows={18} value={source} spellCheck={false} onChange={(event) => { setSource(event.target.value); onChange?.(); }} />
          : <div ref={area} id={id} className="rich-text-area agreement-html" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true"
            aria-labelledby={`${id}-label`} aria-invalid={invalid || undefined} aria-describedby={describedBy} tabIndex={0}
            onInput={sync}
            onClick={(event) => {
              // A field can't hold the cursor, so a click on one puts it beside it, on the nearest side.
              const chip = (event.target as Element).closest<HTMLElement>("[data-field]"), selection = document.getSelection();
              if (!chip || !selection || !selection.isCollapsed) return;
              const box = chip.getBoundingClientRect(), before = event.clientX < box.left + box.width / 2;
              let beside = before ? chip.previousSibling : chip.nextSibling;
              // Without text there to hold the cursor, an invisible space does. It isn't saved.
              if (!(beside instanceof Text)) { beside = document.createTextNode("\u200B"); if (before) chip.before(beside); else chip.after(beside); }
              const place = document.createRange();
              place.setStart(beside, before ? (beside.textContent ?? "").length : 0);
              place.collapse(true);
              selection.removeAllRanges();
              selection.addRange(place);
            }}
            onPaste={(event) => {
              // Keep the layout of a pasted contract, without anything that could run in the page.
              const pasted = event.clipboardData.getData("text/html");
              if (!pasted) return;
              event.preventDefault();
              document.execCommand("insertHTML", false, shown(scrubHtml(pasted)));
              sync();
            }} />}
        <input type="hidden" name="content" value={source ?? html} />
        {uploading && <p className="field-hint" role="status">{t("Adding the image…")}</p>}
        {note && <p className="field-error" role="alert">{t(note)}</p>}
        <small className="field-hint">{live ? t("Marked words come from the customer and the contract's details, and follow them until it is signed.") : null} {t("Paste a formatted contract, or use Edit HTML to paste its source. Scripts and unsafe styles are removed when you save.")}</small>
      </div>}
  </div>;
}
