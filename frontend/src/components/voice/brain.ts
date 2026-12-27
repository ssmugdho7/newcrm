/**
 * Voice commands, the optional part: when the rules are not sure what was meant and the company has
 * added an AI key, the words go to the AI. It only answers with commands this file knows, and they
 * run through the same hands as always: it cannot delete, send, pay or approve either.
 */
import type { Box, Press } from "./hands";
import { kindOf, type Part } from "./fields";
import type { Catalog, Command, FilterId, Heard } from "./understand";
import { toWords, words, type Lang } from "./words";

export type Question = {
  /** What was heard: the best guess first, then other hearings, also in the other language. */
  said: string[];
  lang: Lang;
  pages: Array<{ id: string; name: string; filters: string[]; search: boolean }>;
  records: Array<{ id: string; name: string }>;
  here: { page: string; boxes: string[]; buttons: string[] };
  /** The command before this one, for "no, the other one". */
  before: string;
  today: string;
};
export type Step = { do: string; target: string; query: string; filter: string; number: number; fields: Array<{ box: string; value: string }> };
export type Plan = { steps: Step[]; reply: string; lang: Lang };

const some = (list: string[], most: number) => [...new Set(list.map((x) => x.replace(/\s+/g, " ").trim().slice(0, 60)).filter(Boolean))].slice(0, most);

const ROWS = "tbody,[data-row],li,nav,[role=option]";
/** "Active: Juan Pérez" */
const NAMED = /: \S/;
/** "Unpaid · 1 $2,640.00" → "Unpaid" */
const bare = (text: string) => text.replace(/^(\D+?)\s+[·(]?\s*\$?\d.*$/, "$1");

export function question(catalog: Catalog, said: string[], lang: Lang, boxes: Box[], buttons: Press[], before: string): Question {
  const here = catalog.pages.find((p) => p.href.split("?")[0] === location.pathname);
  return {
    said: some(
      said.map((s) => s.slice(0, 400)),
      5,
    ).map((s) => s),
    lang,
    pages: catalog.pages.map((p) => {
      const list = catalog.lists.find((l) => l.page === p.id);
      return { id: p.id, name: p.names.en[0] ?? p.names.es[0] ?? p.id, filters: Object.keys(list?.filters ?? {}), search: Boolean(list?.search) };
    }),
    records: catalog.creates.map((c) => ({ id: c.id, name: c.names.en[0] ?? c.id })),
    here: {
      page: here?.id ?? "",
      // Rows, cards and chosen values can hold people's names: those stay here.
      boxes: some(
        boxes.filter((b) => !b.el.closest(ROWS) && !NAMED.test(b.label)).map((b) => b.label),
        60,
      ),
      buttons: some(
        buttons
          .filter((b) => !(b.el instanceof HTMLAnchorElement) && !NAMED.test(b.text) && !b.el.closest(ROWS) && !b.el.matches("[role=combobox],[aria-haspopup=dialog][id],[aria-haspopup=listbox]"))
          .map((b) => bare(b.text)),
        50,
      ),
    },
    before: before.slice(0, 300),
    today: new Date().toLocaleDateString("en-CA") + " " + new Date().toLocaleDateString("en-US", { weekday: "long" }),
  };
}

const PLAIN = new Set(["back", "forward", "reload", "close", "next", "previous", "save", "clear", "dark", "light", "undo"]);

/** The AI's answer as commands. Anything that does not exist here is left out. */
export function fromPlan(plan: Plan, catalog: Catalog): Heard | null {
  const list = plan.steps.slice(0, 6).map((s) => commandOf(s, catalog));
  // Half a plan can do the wrong half.
  if (!list.length || list.some((c) => !c)) return null;
  const heard = (list as Command[]).map((command): Heard => ({ command, lang: plan.lang === "es" ? "es" : "en", quick: false, free: true, sure: true }));
  return { ...heard[0]!, ...(heard.length > 1 ? { then: heard.slice(1) } : {}) };
}

function commandOf(s: Step, catalog: Catalog): Command | null {
  const page = catalog.pages.find((p) => p.id === s.target);
  const parts: Part[] = s.fields
    .filter((f) => f.box.trim() && f.value.trim())
    .map((f) => ({ label: words(f.box), kind: kindOf(f.box), value: toWords(f.value), exact: f.value.trim() }))
    .filter((p) => p.value.length);
  switch (s.do) {
    case "go":
      return page ? { do: "go", page } : null;
    case "list": {
      const l = page && catalog.lists.find((x) => x.page === page.id);
      if (!page) return null;
      if (!l) return { do: "go", page };
      const filter = l.filters && s.filter in l.filters ? (s.filter as FilterId) : undefined;
      const q = l.search ? s.query.trim() : "";
      return filter || q ? { do: "list", page, list: l, filter: q ? undefined : filter, q: q || undefined, open: true } : { do: "go", page };
    }
    case "find":
      return s.query.trim() ? { do: "find", q: s.query.trim() } : null;
    case "create": {
      const what = catalog.creates.find((c) => c.id === s.target);
      return what ? { do: "create", what, lead: [], parts } : null;
    }
    case "fill":
      return parts.length ? { do: "fill", parts } : null;
    case "press":
      return s.target.trim() ? { do: "press", words: words(s.target), said: s.target.trim(), verb: true } : null;
    case "check":
    case "uncheck":
      return s.target.trim() ? { do: "check", words: words(s.target), said: s.target.trim(), on: s.do === "check" } : null;
    case "pick":
      return s.number ? { do: "pick", n: Math.max(-1, Math.min(50, Math.round(s.number))) } : null;
    case "scroll_down":
    case "scroll_up":
    case "scroll_top":
    case "scroll_bottom":
      return { do: "scroll", to: s.do.slice(7) as "down" | "up" | "top" | "bottom" };
    case "ask":
      return s.query.trim() ? { do: "ask", question: s.query.trim() } : null;
    default:
      return PLAIN.has(s.do) ? ({ do: s.do } as Command) : null;
  }
}
