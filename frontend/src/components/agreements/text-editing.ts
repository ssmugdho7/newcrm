import type { TableChange } from "./editor-toolbar";

type Exec = (command: string, value?: string) => void;

/** Commands whose result is only kept as a style. The others give plain tags such as <u>, which the API keeps. */
const styled = ["foreColor", "hiliteColor", "fontName"];

export function runCommand(command: string, value?: string) {
  document.execCommand("styleWithCSS", false, String(styled.includes(command)));
  document.execCommand(command, false, value);
}

/** Puts the cursor back where it was in the text, or at its end. */
export function focusText(area: HTMLElement | null, range: Range | null) {
  if (!area) return;
  area.focus();
  const selection = document.getSelection();
  if (!selection) return;
  selection.removeAllRanges();
  if (range && area.contains(range.startContainer)) selection.addRange(range);
  else { const end = document.createRange(); end.selectNodeContents(area); end.collapse(false); selection.addRange(end); }
}

/** Browsers only know sizes 1 to 7, so the largest marks the place and becomes real points. The words stay selected, ready for a color too. */
export function sizeText(area: HTMLElement | null, points: number, exec: Exec) {
  if (!points) return;
  exec("fontSize", "7");
  const sized = [...area?.querySelectorAll('font[size="7"]') ?? []].map((font) => {
    const span = document.createElement("span");
    span.style.fontSize = `${points}pt`;
    span.append(...font.childNodes);
    font.replaceWith(span);
    return span;
  });
  if (sized.length) document.getSelection()?.setBaseAndExtent(sized[0], 0, sized[sized.length - 1], sized[sized.length - 1].childNodes.length);
}

/** Adds a table, or changes the one the cursor is in. False: the cursor isn't in a table. */
export function changeTable(area: HTMLElement | null, range: Range | null, change: TableChange, exec: Exec): boolean {
  if (typeof change === "object") {
    const [rows, columns] = change.insert;
    const row = `<tr>${"<td><br></td>".repeat(columns)}</tr>`;
    exec("insertHTML", `<table border="1" style="width: 100%"><tbody>${row.repeat(rows)}</tbody></table><p><br></p>`);
    return true;
  }
  const at = range?.startContainer;
  const cell = (at instanceof Element ? at : at?.parentElement)?.closest<HTMLTableCellElement>("td, th");
  const row = cell?.closest("tr"), table = cell?.closest("table");
  if (!cell || !row || !table || !area?.contains(table)) return false;
  const column = cell.cellIndex;
  const blank = (from: Element) => { const next = from.cloneNode(false) as HTMLElement; next.innerHTML = "<br>"; return next; };
  if (change === "row") { const next = row.cloneNode(false) as HTMLElement; next.append(...[...row.cells].map(blank)); row.after(next); }
  else if (change === "column") for (const each of table.rows) { const beside = each.cells[Math.min(column, each.cells.length - 1)]; beside?.after(blank(beside)); }
  else if (change === "delete-row") row.remove();
  else if (change === "delete-column") for (const each of [...table.rows]) each.cells[column]?.remove();
  if (change === "delete-table" || !table.querySelector("td, th")) table.remove();
  return true;
}
