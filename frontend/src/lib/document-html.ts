/**
 * Browser helpers for formatted contract text. The API cleans every save with an allow-list
 * (SafeHtml::document), so these only keep the editor itself safe and tidy: pasted or typed HTML
 * is parsed in an inert document and scrubbed before it is shown in the editor.
 */
const dropped = "script,style,iframe,object,embed,link,meta,base,form,input,button,select,textarea,noscript,template,svg,math,video,audio";

export function scrubHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  doc.querySelectorAll(dropped).forEach((node) => node.remove());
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
