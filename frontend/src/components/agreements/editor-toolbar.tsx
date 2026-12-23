"use client";

import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Bold, Highlighter, Indent, Italic, Link2, List, ListOrdered, Minus, Outdent, Redo2, RemoveFormatting, SeparatorHorizontal, Strikethrough, Superscript, Table, Underline, Undo2, Unlink } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { applyCommand, type Command } from "../knowledge-base/rich-text-editor";

const groups: Command[][] = [
  [{ label: "Undo", icon: Undo2, command: "undo", shortcut: "Ctrl+Z" }, { label: "Redo", icon: Redo2, command: "redo", shortcut: "Ctrl+Y" }],
  [{ label: "Bold", icon: Bold, command: "bold", shortcut: "Ctrl+B" }, { label: "Italic", icon: Italic, command: "italic", shortcut: "Ctrl+I" },
    { label: "Underline", icon: Underline, command: "underline", shortcut: "Ctrl+U" }, { label: "Strikethrough", icon: Strikethrough, command: "strikeThrough" }, { label: "Superscript", icon: Superscript, command: "superscript" }],
  [{ label: "Align left", icon: AlignLeft, command: "justifyLeft" }, { label: "Center", icon: AlignCenter, command: "justifyCenter" }, { label: "Align right", icon: AlignRight, command: "justifyRight" }, { label: "Justify", icon: AlignJustify, command: "justifyFull" }],
  [{ label: "Bulleted list", icon: List, command: "insertUnorderedList" }, { label: "Numbered list", icon: ListOrdered, command: "insertOrderedList" }, { label: "Less indent", icon: Outdent, command: "outdent" }, { label: "More indent", icon: Indent, command: "indent" }],
  [{ label: "Add link", icon: Link2, command: "createLink" }, { label: "Remove link", icon: Unlink, command: "unlink" }, { label: "Line", icon: Minus, command: "insertHorizontalRule" },
    { label: "Page break", icon: SeparatorHorizontal, command: "insertHTML", value: '<div style="page-break-after: always"><br></div><p><br></p>' }, { label: "Clear formatting", icon: RemoveFormatting, command: "removeFormat" }],
];
const fonts = "Arial|Georgia|Times New Roman|Verdana|Tahoma|Courier New".split("|");
const sizes = [8, 9, 10, 11, 12, 14, 16, 18, 24, 36];
const inks = ["#000000", "#4a5568", "#c0392b", "#0e6f5b", "#1f5fa8", "#b7600a"];
const highlights = ["#ffffff", "#fff3a3", "#c9f2d8", "#cfe5fb", "#fbd3d3"];

type Props = {
  label: string;
  disabled: boolean;
  exec: (command: string, value?: string) => void;
  /** Points, or a table change: things the browser has no single command for. */
  size: (points: number) => void;
  table: (change: TableChange) => void;
  children?: React.ReactNode;
};
export type TableChange = { insert: [rows: number, columns: number] } | "row" | "column" | "delete-row" | "delete-column" | "delete-table";

/** The buttons above a contract's text: what the legacy editor's floating bar offered, always in view. */
export function EditorToolbar({ label, disabled, exec, size, table, children }: Props) {
  const t = useT();
  const keep = (event: React.MouseEvent) => event.preventDefault();
  const reset = (event: React.ChangeEvent<HTMLSelectElement>) => { const { value } = event.target; event.target.value = ""; return value; };
  return <div className="rich-text-toolbar contract-toolbar" role="toolbar" aria-label={t("{label} formatting", { label })}>
    <span className="tool-group">
      <select aria-label={t("Text style")} defaultValue="" disabled={disabled} onChange={(event) => exec("formatBlock", reset(event))}>
        <option value="" disabled>{t("Style")}</option><option value="<p>">{t("Paragraph")}</option><option value="<h2>">{t("Heading")}</option><option value="<h3>">{t("Subheading")}</option><option value="<h4>">{t("Small heading")}</option><option value="<blockquote>">{t("Quote")}</option></select>
      <select aria-label={t("Font")} defaultValue="" disabled={disabled} onChange={(event) => exec("fontName", reset(event))}>
        <option value="" disabled>{t("Font")}</option>{fonts.map((font) => <option key={font} style={{ fontFamily: font }}>{font}</option>)}</select>
      <select aria-label={t("Text size")} defaultValue="" disabled={disabled} onChange={(event) => size(Number(reset(event)))}>
        <option value="" disabled>{t("Size")}</option>{sizes.map((points) => <option key={points} value={points}>{t("{points} pt", { points })}</option>)}</select>
    </span>
    {groups.map((group) => <span className="tool-group" key={group[0].label}>{group.map((item) => {
      const { icon: Icon, shortcut } = item, text = t(item.label);
      return <button key={item.label} type="button" className="icon-button" title={shortcut ? `${text} (${shortcut})` : text} aria-label={text} disabled={disabled} onMouseDown={keep} onClick={() => applyCommand(item, exec, t)}><Icon size={16} aria-hidden="true" /></button>;
    })}</span>)}
    <span className="tool-group">
      <Swatches name={t("Text color")} icon={<Baseline size={16} aria-hidden="true" />} colors={inks} disabled={disabled} pick={(color) => exec("foreColor", color)} />
      <Swatches name={t("Highlight")} icon={<Highlighter size={16} aria-hidden="true" />} colors={highlights} disabled={disabled} pick={(color) => exec("hiliteColor", color)} />
      <details className="tool-pop" onToggle={closeOutside}><summary className="icon-button" title={t("Table")} aria-label={t("Table")} aria-disabled={disabled || undefined} onMouseDown={keep}><Table size={16} aria-hidden="true" /></summary>
        <div className="tool-pop-body panel">
          {([[2, 2], [3, 3], [4, 2], [5, 4]] as const).map(([rows, columns]) => <button key={`${rows}-${columns}`} type="button" className="menu-item" disabled={disabled} onMouseDown={keep} onClick={(event) => { closePop(event); table({ insert: [rows, columns] }); }}>{t("Insert table, {rows} rows × {columns} columns", { rows, columns })}</button>)}
          <hr />
          {([["row", "Add a row below"], ["column", "Add a column after"], ["delete-row", "Delete this row"], ["delete-column", "Delete this column"], ["delete-table", "Delete the table"]] as const).map(([change, text]) =>
            <button key={change} type="button" className="menu-item" disabled={disabled} onMouseDown={keep} onClick={(event) => { closePop(event); table(change); }}>{t(text)}</button>)}
        </div></details>
      {children}
    </span>
  </div>;
}

const closePop = (event: React.MouseEvent) => event.currentTarget.closest("details")?.removeAttribute("open");
/** Clicking anywhere else closes the little window again. */
function closeOutside(event: React.SyntheticEvent<HTMLDetailsElement>) {
  const pop = event.currentTarget;
  if (!pop.open) return;
  const close = (pressed: PointerEvent) => {
    if (pop.contains(pressed.target as Node)) return;
    pop.open = false;
    document.removeEventListener("pointerdown", close);
  };
  document.addEventListener("pointerdown", close);
}

function Swatches({ name, icon, colors, disabled, pick }: { name: string; icon: React.ReactNode; colors: string[]; disabled: boolean; pick: (color: string) => void }) {
  return <details className="tool-pop" onToggle={closeOutside}><summary className="icon-button" title={name} aria-label={name} aria-disabled={disabled || undefined} onMouseDown={(event) => event.preventDefault()}>{icon}</summary>
    <div className="tool-pop-body panel swatches">{colors.map((color) => <button key={color} type="button" className="color-dot" style={{ background: color }} aria-label={`${name} ${color}`} disabled={disabled}
      onMouseDown={(event) => event.preventDefault()} onClick={(event) => { closePop(event); pick(color); }} />)}</div></details>;
}
