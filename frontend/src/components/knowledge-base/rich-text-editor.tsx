"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote, RemoveFormatting, Unlink } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import type { T } from "@/lib/i18n";

export type Command = { label: string; icon: typeof Bold; command: string; value?: string; shortcut?: string };

export const commands: Command[] = [
  { label: "Bold", icon: Bold, command: "bold", shortcut: "Ctrl+B" },
  { label: "Italic", icon: Italic, command: "italic", shortcut: "Ctrl+I" },
  { label: "Heading", icon: Heading2, command: "formatBlock", value: "<h2>" },
  { label: "Subheading", icon: Heading3, command: "formatBlock", value: "<h3>" },
  { label: "Bulleted list", icon: List, command: "insertUnorderedList" },
  { label: "Numbered list", icon: ListOrdered, command: "insertOrderedList" },
  { label: "Quote", icon: Quote, command: "formatBlock", value: "<blockquote>" },
  { label: "Add link", icon: Link2, command: "createLink" },
  { label: "Remove link", icon: Unlink, command: "unlink" },
  { label: "Clear formatting", icon: RemoveFormatting, command: "removeFormat" },
];

/** Runs one toolbar command. Links ask for an address and accept only https, mailto: and tel:. */
export function applyCommand({ command, value }: Command, exec: (command: string, value?: string) => void, t: T) {
  if (command === "createLink") {
    const url = window.prompt(t("Link address (https://…, mailto: or tel:)"), "https://")?.trim();
    if (url && /^(https?:\/\/|mailto:|tel:)\S+$/i.test(url)) exec("createLink", url);
    return;
  }
  exec(command, value);
  if (command === "removeFormat") exec("formatBlock", "<p>");
}

/**
 * A small rich-text editor for help articles. It writes HTML into a hidden input named `name`.
 * The API cleans that HTML with an allow-list on save, so this editor is about comfort, not safety.
 */
export function RichTextEditor({ name, label, defaultValue = "", invalid, describedBy }: { name: string; label: string; defaultValue?: string; invalid?: boolean; describedBy?: string }) {
  const t = useT();
  const editor = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState(defaultValue);
  const labelId = useId();

  useEffect(() => {
    // Start with a paragraph so the first line typed is a proper block, and Enter makes new paragraphs.
    if (editor.current) editor.current.innerHTML = defaultValue || "<p><br></p>";
    document.execCommand("defaultParagraphSeparator", false, "p");
  }, [defaultValue]);

  const sync = () => setHtml(editor.current?.innerHTML ?? "");
  const exec = (command: string, value?: string) => {
    if (document.activeElement !== editor.current) editor.current?.focus();
    document.execCommand(command, false, value);
    sync();
  };

  const apply = (item: Command) => applyCommand(item, exec, t);

  return <div className="rich-text">
    <span className="field-label" id={labelId}>{label}</span>
    <div className="rich-text-toolbar" role="toolbar" aria-label={t("{label} formatting", { label })} aria-controls={`${labelId}-area`}>
      {commands.map((item) => { const { icon: Icon, shortcut } = item; const text = t(item.label); return <button key={text} type="button" className="icon-button" title={shortcut ? `${text} (${shortcut})` : text} aria-label={text}
        onMouseDown={(event) => event.preventDefault()} onClick={() => apply(item)}><Icon size={16} aria-hidden="true" /></button>; })}
    </div>
    <div ref={editor} id={`${labelId}-area`} className="rich-text-area kb-body" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true"
      aria-labelledby={labelId} aria-invalid={invalid || undefined} aria-describedby={describedBy} tabIndex={0}
      onInput={sync} onBlur={sync}
      onPaste={(event) => {
        // Paste as plain text so formatting from Word or web pages doesn't come along.
        event.preventDefault();
        document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
        sync();
      }} />
    <input type="hidden" name={name} value={html} />
  </div>;
}
