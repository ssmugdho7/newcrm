"use client";

import { useEffect, useId, useRef, useState } from "react";
import { EditorToolbar } from "@/components/agreements/editor-toolbar";
import { changeTable, focusText, runCommand, sizeText } from "@/components/agreements/text-editing";
import { useT } from "@/components/i18n-provider";
import { scrubHtml } from "@/lib/document-html";

/** The text of a note, with the same buttons as a contract: fonts, sizes, colors, alignment and tables. Pasted text keeps its look. The API cleans the HTML on save. */
export function NoteTextEditor({ name, label, defaultValue = "", invalid }: { name: string; label: string; defaultValue?: string; invalid?: boolean }) {
  const t = useT();
  const area = useRef<HTMLDivElement>(null);
  const range = useRef<Range | null>(null);
  const [html, setHtml] = useState(defaultValue);
  const [outside, setOutside] = useState(false);
  const labelId = useId();

  useEffect(() => {
    // Start with a paragraph so the first line typed is a proper block, and Enter makes new paragraphs.
    if (area.current) area.current.innerHTML = scrubHtml(defaultValue) || "<p><br></p>";
    document.execCommand("defaultParagraphSeparator", false, "p");
  }, [defaultValue]);

  // The lists of the toolbar take the focus; the change still belongs where the cursor was.
  useEffect(() => {
    const remember = () => {
      const selection = document.getSelection();
      if (selection && selection.rangeCount > 0 && area.current?.contains(selection.anchorNode)) range.current = selection.getRangeAt(0).cloneRange();
    };
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, []);

  const sync = () => setHtml(area.current?.innerHTML ?? "");
  const exec = (command: string, value?: string) => {
    if (document.activeElement !== area.current) focusText(area.current, range.current);
    runCommand(command, value);
    sync();
  };

  return <div className="rich-text">
    <span className="field-label" id={labelId}>{label}</span>
    <EditorToolbar label={label} disabled={false} exec={exec} size={(points) => { sizeText(area.current, points, exec); sync(); }} table={(change) => { setOutside(!changeTable(area.current, range.current, change, exec)); sync(); }} />
    <div ref={area} className="rich-text-area kb-body note-text" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-labelledby={labelId} aria-invalid={invalid || undefined} tabIndex={0}
      onInput={sync} onBlur={sync}
      onPaste={(event) => {
        const pasted = event.clipboardData.getData("text/html");
        if (!pasted) return;
        event.preventDefault();
        document.execCommand("insertHTML", false, scrubHtml(pasted));
        sync();
      }} />
    {outside && <p className="field-error" role="alert">{t("Click inside a table first.")}</p>}
    <input type="hidden" name={name} value={html} />
  </div>;
}
