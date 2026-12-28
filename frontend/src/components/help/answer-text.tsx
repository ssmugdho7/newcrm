import type { ReactNode } from "react";
import Link from "@/platform/link";

const pagePath = /^\/admin(?:\/[a-z0-9-]+)*(?:\?[a-z0-9_=&-]*)?$/;

/** Bold text and links to staff pages. Any other link stays plain text, so an answer can't lead out of the CRM. */
function inline(text: string, onLeave: () => void): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g).map((part, index) => {
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const label = link[1].replace(/\*\*/g, "");
      return pagePath.test(link[2]) ? <Link key={index} href={link[2]} onClick={onLeave}>{label}</Link> : label;
    }
    // A bold name can hold a link: **[Leads](/admin/leads)**.
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{inline(part.slice(2, -2), onLeave)}</strong>;
    return part.replace(/\*\*|\*$|`/g, "");
  });
}

type Block = { kind: "p"; lines: string[] } | { kind: "ol"; items: { value: number; text: string }[] } | { kind: "ul"; items: string[] };

/** The few Markdown forms the help answers use, as elements. Nothing in an answer is ever treated as HTML. */
export function AnswerText({ text, onLeave }: { text: string; onLeave: () => void }) {
  const blocks: Block[] = [];
  let fresh = true;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) { fresh = true; continue; }
    const last = blocks.at(-1);
    const step = /^(\d{1,2})[.)]\s+(.*)$/.exec(line);
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    if (step) {
      const item = { value: Number(step[1]), text: step[2] };
      if (last?.kind === "ol") last.items.push(item); else blocks.push({ kind: "ol", items: [item] });
    } else if (bullet) {
      if (last?.kind === "ul") last.items.push(bullet[1]); else blocks.push({ kind: "ul", items: [bullet[1]] });
    } else {
      const words = line.replace(/^#{1,6}\s+/, "");
      if (last?.kind === "p" && !fresh) last.lines.push(words); else blocks.push({ kind: "p", lines: [words] });
    }
    fresh = false;
  }
  return blocks.map((block, index) => block.kind === "p" ? <p key={index}>{inline(block.lines.join(" "), onLeave)}</p>
    : block.kind === "ol" ? <ol key={index}>{block.items.map((item, at) => <li key={at} value={item.value}>{inline(item.text, onLeave)}</li>)}</ol>
    : <ul key={index}>{block.items.map((item, at) => <li key={at}>{inline(item, onLeave)}</li>)}</ul>);
}
