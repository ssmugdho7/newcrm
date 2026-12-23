/**
 * Browser helpers for formatted contract text. The API cleans every save with an allow-list
 * (SafeHtml::document), so these only keep the editor itself safe and tidy: pasted or typed HTML
 * is parsed in an inert document and scrubbed before it is shown in the editor.
 */
const embeds = /^https:\/\/(?:(?:www\.)?youtube\.com|www\.youtube-nocookie\.com|player\.vimeo\.com)\//i;

/** The player's address for a YouTube or Vimeo page, or null for anything else. */
export function videoEmbed(address: string): string | null {
  let url: URL;
  try { url = new URL(address.trim().replace(/^(?!https?:\/\/)/i, "https://")); } catch { return null; }
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const path = url.pathname.split("/").filter(Boolean);
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = path.find((part) => /^\d+$/.test(part));
    return id ? `https://player.vimeo.com/video/${id}` : null;
  }
  const id = host === "youtu.be" ? path[0] : host === "youtube.com" || host === "youtube-nocookie.com" ? url.searchParams.get("v") ?? (["embed", "shorts", "live"].includes(path[0]) ? path[1] : null) : null;
  return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}

const dropped = "script,style,object,embed,link,meta,base,form,input,button,select,textarea,noscript,template,svg,math,video,audio";

export function scrubHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  doc.querySelectorAll(dropped).forEach((node) => node.remove());
  // Only a YouTube or Vimeo player stays, with nothing on it but its address and the limits the API gives it too.
  doc.querySelectorAll("iframe").forEach((frame) => {
    const src = frame.getAttribute("src") ?? "";
    if (!embeds.test(src)) { frame.remove(); return; }
    for (const attribute of [...frame.attributes]) frame.removeAttribute(attribute.name);
    for (const [name, value] of Object.entries({ src, title: "Embedded video", loading: "lazy", allowfullscreen: "", referrerpolicy: "strict-origin-when-cross-origin", sandbox: "allow-scripts allow-same-origin allow-presentation allow-popups" })) frame.setAttribute(name, value);
  });
  doc.body.querySelectorAll("*").forEach((element) => {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim().toLowerCase();
      if (name.startsWith("on") || name === "srcdoc" || name === "formaction" || ((name === "href" || name === "src") && /^(javascript|vbscript|data:text)/.test(value.replace(/\s+/g, "")))) element.removeAttribute(attribute.name);
    }
  });
  // Word adds comments and namespaced tags; drop comments, keep text.
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((node) => node.parentNode?.removeChild(node));
  return doc.body.innerHTML;
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain text (paragraphs split by blank lines) as simple HTML. */
export function textToHtml(text: string): string {
  return text.replace(/\r\n/g, "\n").split(/\n{2,}/).map((block) => block.trim()).filter(Boolean)
    .map((block) => `<p>${escape(block).replace(/\n/g, "<br>")}</p>`).join("");
}

/** Formatted HTML as readable plain text, keeping paragraphs, line breaks and list bullets. */
export function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  doc.querySelectorAll("br").forEach((node) => node.replaceWith("\n"));
  doc.querySelectorAll("li").forEach((node) => node.prepend("• "));
  doc.querySelectorAll("td,th").forEach((node) => node.append(" "));
  doc.querySelectorAll("p,div,h1,h2,h3,h4,h5,h6,li,tr,blockquote,table,ul,ol").forEach((node) => node.append("\n\n"));
  return (doc.body.textContent ?? "").replace(/ /g, " ").split("\n").map((line) => line.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/* ---------- Fields shown as what they will say ----------
   The saved text keeps names such as {client_company}. While it is written, each one is a small
   read-only piece with the customer's real name or amount in it, so staff read the finished text. */

const fieldName = /\{([a-z0-9_]{1,80})\}/gi;
const initialsNames = new Set(["customer_initials", "contacts_initials", "contact_initials", "initials", "c_initials", "c_initial"]);
export type FieldTexts = { empty: (label: string) => string; initials: string; unknown: string };
type Fields = Record<string, { label: string; value: string }>;

function paint(chip: HTMLElement, name: string, fields: Fields, texts: FieldTexts) {
  const key = name.toLowerCase();
  const field = Object.hasOwn(fields, key) ? fields[key] : null;
  const state = initialsNames.has(key) ? "initials" : !field ? "unknown" : field.value ? "filled" : "empty";
  chip.className = `merge-field ${state}`;
  chip.title = state === "initials" ? texts.initials : field ? field.label : texts.unknown;
  chip.textContent = state === "initials" ? "______" : !field ? `{${name}}` : field.value || texts.empty(field.label);
}

/** Saved text with every field turned into its read-only piece. Fields inside attributes, such as a link's address, stay as they are. */
export function showFields(html: string, fields: Fields, texts: FieldTexts): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];
  while (walker.nextNode()) if ((walker.currentNode.textContent ?? "").search(fieldName) >= 0) found.push(walker.currentNode as Text);
  for (const node of found) {
    const pieces = doc.createDocumentFragment();
    let from = 0;
    for (const match of node.data.matchAll(fieldName)) {
      pieces.append(node.data.slice(from, match.index));
      const chip = doc.createElement("span");
      chip.dataset.field = match[1];
      chip.contentEditable = "false";
      paint(chip, match[1], fields, texts);
      pieces.append(chip);
      from = match.index + match[0].length;
    }
    pieces.append(node.data.slice(from));
    node.replaceWith(pieces);
  }
  return doc.body.innerHTML;
}

/** Brings the pieces up to date after a name, date or amount changed. */
export function refreshFields(root: HTMLElement, fields: Fields, texts: FieldTexts) {
  root.querySelectorAll<HTMLElement>("[data-field]").forEach((chip) => paint(chip, chip.dataset.field ?? "", fields, texts));
}

/** The text to save: every piece is its {name} again. */
export function hideFields(root: HTMLElement): string {
  const copy = root.cloneNode(true) as HTMLElement;
  copy.querySelectorAll<HTMLElement>("[data-field]").forEach((chip) => chip.replaceWith(`{${chip.dataset.field}}`));
  return copy.innerHTML.replaceAll("\u200B", "");
}

/** The field names used in a text, in order, without repeats. */
export function fieldsIn(html: string): string[] {
  return [...new Set([...html.matchAll(fieldName)].map((match) => match[1].toLowerCase()))];
}
export const isInitials = (name: string) => initialsNames.has(name);
