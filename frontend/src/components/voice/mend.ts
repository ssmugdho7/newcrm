/**
 * Voice commands, part 6: how people really talk. They hesitate, repeat words, change their mind halfway
 * ("no wait, customers"), ask for two things at once, and get misheard. This puts such a sentence
 * right and hands it to `once` (understand.ts). Still plain rules: no AI, no network, about a millisecond.
 */
import { cutParts, kindOf, type Part } from "./fields";
import type { Form } from "./form";
import { common, fixedCommand, languageOf, NONE, once, trimSmall, verb, type Catalog, type Command, type Heard, type Names, type Page, type Screen, type VerbId } from "./understand";
import { madeOn, oneMore } from "./questions";
import { isSmall, plain, readDate, readNumber, readTime, strip, toWords, type Lang, type Word } from "./words";

const list = (text: string) =>
  text
    .split(",")
    .map((p) => plain(p).split(" "))
    .sort((a, b) => b.length - a.length);
const at = (words: Word[], i: number, phrase: string[]) => i >= 0 && i + phrase.length <= words.length && phrase.every((w, k) => words[i + k]!.n === w);
const anyAt = (words: Word[], i: number, phrases: string[][]) => phrases.find((p) => at(words, i, p)) ?? null;
const VERBS: VerbId[] = ["open", "create", "find", "press", "set", "on", "off", "guard"];
const verbAt = (words: Word[], ids = VERBS) =>
  ids.reduce(
    (most, id) =>
      Math.max(
        most,
        verb(
          id,
          words.map((w) => w.n),
        )?.used ?? 0,
      ),
    0,
  );

/* ------------------------------------------------------------------ hesitating and repeating */

const HESITATE = new Set("um uh uhm umm uhh er erm hmm hm mm mmm eh ehh em ah ahh huh ehm mhm".split(" "));
const FILL_IN = list("you know,o sea,i guess,como se llama esto,how do you say,como se dice");

/** "Open open the uh customers" → "open the customers". Names said twice ("Duran Duran") and digits stay. */
export function clean(words: Word[]): Word[] {
  let out = words.filter((w) => !HESITATE.has(w.n));
  if (!out.length) return words;
  for (const p of FILL_IN) for (let i = 0; i < out.length; i++) if (out.length > p.length && at(out, i, p)) out = [...out.slice(0, i), ...out.slice(i + p.length)];
  // "Abre este… los clientes"
  out = out.filter((w, i) => !(w.n === "este" && /^(el|la|los|las|un|una)$/.test(out[i + 1]?.n ?? "")));
  for (const size of [4, 3, 2, 1])
    for (let i = 0; i + size * 2 <= out.length;) {
      const one = out.slice(i, i + size);
      const same = one.every((w, k) => out[i + size + k]!.n === w.n && !/\d/.test(w.n) && readNumber([w.n]) === null);
      if (same && one.some((w) => common(w.n) || w.n === "no")) out = [...out.slice(0, i), ...out.slice(i + size)];
      else i++;
    }
  return out;
}

/* ------------------------------------------------------------------ changing one's mind */

const CHANGED = list(
  "no wait,wait no,no no wait,oh wait,wait sorry,oh sorry,no sorry,sorry no,i mean,i meant,no i mean,no i meant,sorry i mean,sorry i meant,scratch that,strike that,no scratch that,correction,no actually,actually no,actually,make that,no make that,or rather,sorry,hold on,no hold on,no not that,oops,wait," +
    "no perdon,perdon no,ay perdon,ay no perdon,perdon,perdoname,digo,no digo,mejor dicho,no mejor dicho,no espera,espera no,no espera no,espera,quiero decir,quise decir,no quiero decir,no quise decir,corrijo,no mejor,o mejor,disculpa,no disculpa,no no,ay no,me equivoque,no me equivoque",
);
const NEVER_MIND = list(
  "never mind,nevermind,no never mind,forget it,no forget it,forget that,no cancel that,cancel that,scratch that,olvidalo,no olvidalo,dejalo,no dejalo,no dejalo asi,mejor no,no mejor no,no importa,cancela eso,no cancela eso,ya no",
);
/** Said first: the last thing was not what they wanted. Longest first. */
const NOT_THAT = list(
  "no no,no i said,no no i said,i said,no i meant,i meant,no i mean,not that,not that one,no not that,no not that one,no thats wrong,thats wrong,wrong,no wrong,no thats not it,thats not it,no i want,no i wanted,no," +
    "no dije,te dije,no te dije,no no dije,dije,quise decir,no quise decir,no quiero decir,eso no,no eso no,no era eso,eso no era,no es eso,no quiero eso,no quiero,no yo dije,yo dije,no quería",
);
const SORRY = list("sorry,oh sorry,perdon,disculpa,i mean,digo,actually,wait,espera,oops");
const CHATTER = new Set(
  "and but so well then anyway anyways actually basically okay ok right alright um uh can could would should will you i we just now please want wanna need like to be able try let me us lets hey here there also maybe good great nice cool yes yeah no it did not didnt work im done finished ready thats all everything looks look good correct fine for do is this that the thing what guys look see pero entonces bueno pues este y ya ahora quiero queria necesito puedes podrias puede que me tu yo te eso asi oye mira a ver si no funciono mejor".split(
    " ",
  ),
);
/** Said while thinking, and nothing else: no answer needed. */
const HUSH = new Set(
  "um uh uhm umm uhh er erm hmm hm mm mmm eh ehh em ah ahh huh ehm mhm oh ooh okay ok okey well so anyway anyways alright right and but then like now hey hi hello wow great cool nice thanks thank you see look lets let me actually basically the a i you good perfect bueno pues entonces este y pero oye hola gracias aja ya vale mira ver genial perfecto listo".split(
    " ",
  ),
);
export const isHush = (text: string) => {
  const n = toWords(text).map((w) => w.n);
  return n.length > 0 && n.length <= 4 && !fixedCommand(n) && n.every((w) => HUSH.has(w));
};
const NAMES = new Set<Part["kind"]>(["name", "first", "last", "company", "customer", "vendor", "city", "assigned", "project"]);

const isTime = (words: Word[]) => readTime(words.map((w) => w.n))?.used === words.length;
const isDate = (words: Word[]) => readDate(words.map((w) => w.n))?.used === words.length;
const isNumber = (words: Word[]) => words.length > 0 && words.every((w) => /^[$+]?[\d-]+$/.test(w.n) || readNumber([w.n]) !== null);

/** "Call it order shingles", "ponle de nombre…": the words after it are the name. On an open form that is its name box. */
const CALL_IT = /(^| )(?:(?:call|name|title) (?:it|this)|ponle (?:de|por|como) (?:nombre|titulo)|llamal[oa]|nombral[oa]|que se llame) (?=\S)/;
const NEW = /^(?:(?:please|can you|could you|quiero|por favor) )*(?:new|create|add|make|start|nuev[oa]|crea|crear|agrega|agregar|haz|anade)\b/;
function named(said: Word[], form: () => boolean): Word[] {
  const hit = CALL_IT.exec(said.map((w) => w.n).join(" "));
  if (!hit) return said;
  const many = (text: string) => text.split(" ").filter(Boolean).length;
  const from = many(hit.input.slice(0, hit.index));
  return [...said.slice(0, from), ...toWords(!NEW.test(hit.input) && form() ? "name is" : "named"), ...said.slice(from + many(hit[0]))];
}

export function understand(text: string, catalog: Catalog, lang: Lang, screen: Screen = NONE): Heard | null {
  // What is on the screen is read once for all the tries below.
  let boxes: string[][] | undefined;
  let presses: string[][] | undefined;
  let mine: string[][] | undefined;
  let tabs: ReturnType<NonNullable<Screen["tabs"]>> | undefined;
  let form: Form | undefined;
  const still: Screen = {
    last: screen.last,
    here: screen.here,
    record: screen.record,
    menu: screen.menu,
    offered: screen.offered,
    asked: screen.asked,
    behind: screen.behind,
    submits: screen.submits,
    ...(screen.form ? { form: () => (form ??= screen.form!()) } : {}),
    labels: () => (boxes ??= screen.labels()),
    buttons: () => (presses ??= screen.buttons()),
    ...(screen.tabs ? { tabs: () => (tabs ??= screen.tabs!()) } : {}),
    ...(screen.own ? { own: () => (mine ??= screen.own!()) } : {}),
  };
  const said = named(toWords(text), () => (still.form?.().fields.length ?? 0) > 0);
  if (!said.length || said.length > 80) return null;
  return new Reader(
    catalog,
    languageOf(
      said.map((w) => w.n),
      lang,
    ),
    still,
  ).read(said, 0);
}

class Reader {
  constructor(
    private catalog: Catalog,
    private lang: Lang,
    private screen: Screen,
  ) {}

  private plain = (words: Word[]) => (words.length ? once(words, this.catalog, this.lang, this.screen) : null);

  read(raw: Word[], depth: number): Heard | null {
    if (fixedCommand(raw.map((w) => w.n))) return this.plain(raw);
    const words = clean(raw);
    const asSaid = this.plain(words);
    if (fixedCommand(words.map((w) => w.n)) || depth > 3) return asSaid;

    // "Open customers… never mind."
    for (const p of NEVER_MIND)
      if (words.length > p.length && at(words, words.length - p.length, p) && !this.inNotes(asSaid))
        return { command: { do: "no" }, lang: this.lang, quick: false, free: false, sure: true, drop: true };

    // "No, I said customers."
    const wrong = anyAt(words, 0, NOT_THAT);
    if (wrong && words.length > wrong.length) {
      const next = this.solid(this.read(words.slice(wrong.length), depth + 1));
      // "No, no, go back" is one step back, not two.
      if (next)
        return {
          ...next,
          undo:
            next.undo ||
            !["fill", "back", "undo", "close", "cancel", "no", "option", "choices", "focus", "step", "empty", "answer", "chat", "halt", "stop", "speed", "volume", "missing", "settings"].includes(
              next.command.do,
            ),
          quick: false,
        };
      const value = words.slice(wrong.length);
      // "No, Tampa", but not "no problem"
      const same = (wrong.join(" ") !== "no" || (value.length < 4 && value.every((w) => /^[\p{Lu}\d]/u.test(w.o) && !common(w.n)))) && this.sameBox(value);
      if (same) return same;
    }
    const sorry = anyAt(words, 0, SORRY);
    if (sorry && words.length > sorry.length) {
      const next = this.solid(this.read(words.slice(sorry.length), depth + 1));
      if (next) return next;
      const same = this.sameBox(words.slice(sorry.length));
      if (same) return same;
    }

    const right = this.inNotes(asSaid) ? words : this.corrected(words, asSaid, depth);
    if (right !== words) return this.read(right, depth + 1);

    // "Save and add contact" is one button.
    if (words.length > 2 && asSaid?.command.do !== "sort" && this.screen.buttons().some((b) => b.length > 2 && b.join(" ") === words.map((w) => w.n).join(" ")))
      return { command: { do: "press", words: words.map((w) => w.n), said: words.map((w) => w.o).join(" "), verb: true }, lang: this.lang, quick: false, free: false, sure: true };
    // "How much came in and how much went out" is one answer.
    const two = asSaid?.command.do === "answer" && asSaid.command.ask.about === "profit" ? null : this.two(words, depth);
    if (two) return two;
    if (asSaid?.sure && !asSaid.weak) return asSaid;
    const asked = this.asked(words);
    if (asked) return asked;
    const begun = this.begun(words);
    if (begun) return begun;

    for (const some of [words, strip(words)])
      for (const other of this.others(some)) {
        const h = this.solid(this.plain(other));
        if (h) return h;
      }
    // "And you could click on…", "I should be able to open…": talk in front of the command.
    for (let i = 1; i < words.length && i <= 7 && CHATTER.has(words[i - 1]!.n); i++) {
      const rest = words.slice(i);
      if (!verbAt(rest) && !fixedCommand(rest.map((w) => w.n))) continue;
      const h = this.solid(this.read(rest, depth + 1));
      if (h && !(h.command.do === "press" && !h.command.verb)) return h;
    }
    return asSaid;
  }

  /** "No, I said Tampa": the box that was just filled in. */
  private sameBox(value: Word[]): Heard | null {
    const label = this.screen.last?.();
    if (!label || !value.length || value.length > 6 || !this.screen.labels().some((l) => l.join(" ") === label.join(" "))) return null;
    const at = this.screen.form?.().last;
    return { command: { do: "fill", parts: [{ label, kind: kindOf(label.join(" ")), value, ...(at?.in ? { in: at.in } : {}) }] }, lang: this.lang, quick: false, free: true, sure: true };
  }

  private solid = (h: Heard | null) => (h?.sure && !h.weak ? h : null);
  /** Notes are kept word for word, also "he said no, wait". */
  private inNotes(h: Heard | null) {
    const c = h?.command;
    return c && (c.do === "create" || c.do === "fill") ? c.parts.some((p) => p.kind === "notes" || p.kind === "description") : c?.do === "ask";
  }

  /** The words as they were meant: "phone 0147 no wait 0148" → "phone 0148". The same list when nothing was taken back. */
  private corrected(words: Word[], asSaid: Heard | null, depth: number): Word[] {
    for (let i = 1; i < words.length; i++) {
      const mark = anyAt(words, i, CHANGED);
      const only = !mark && words[i]!.n === "no" ? ["no"] : null;
      const phrase = mark ?? only;
      if (!phrase) continue;
      const before = words.slice(0, i);
      const after = words.slice(i + phrase.length);
      // "…for Smith, sorry."
      if (!after.length) return mark && !(asSaid?.command.do === "create" && (asSaid.command.what.dated || asSaid.command.what.forIs === "text")) ? before : words;
      const fixed = this.replace(before, after, Boolean(only), depth);
      if (fixed) return fixed;
      i += phrase.length - 1;
    }
    return words;
  }

  private replace(before: Word[], after: Word[], weak: boolean, depth: number): Word[] | null {
    const first = this.plain(before);
    const lead = verbAt(before);
    const ownVerb = verbAt(after, ["open", "create", "find", "press", "guard"]);
    const command = (words: Word[]) => {
      const h = this.solid(this.read(words, depth + 1));
      return h && h.command.do !== "ask" && !(h.command.do === "press" && !h.command.verb) ? h : null;
    };
    const c = first?.command;
    const writing = c && (c.do === "fill" || (c.do === "create" && (c.lead.length || c.parts.length)));

    if (ownVerb && command(after)) return after;
    if (!writing) {
      const verbs = before.slice(0, lead);
      const again = [...verbs, ...after];
      const h = lead ? command(again) : null;
      if (c?.do === "find") return h ? again : null;
      if (h && (!weak || ((h.command.do === "go" || h.command.do === "list" || h.command.do === "create") && !("q" in h.command && h.command.q)))) return again;
      if (weak) return null;
      if (command(after)) return after;
      // "Unpaid invoices, I mean overdue"
      if (c?.do === "list" || c?.do === "go") {
        const page = [...verbs, ...toWords(c.page.names[this.lang][0] ?? c.page.names.en[0]!), ...after];
        if (command(page)) return page;
      }
      return null;
    }

    const parts = c.parts;
    const cut = cutParts(trimSmall(after), this.screen.labels(), c.do === "create");
    if (cut.parts.length && !cut.lead.length) return weak ? null : [...before, ...after];
    // The value said last is the one taken back.
    const values: Array<{ kind?: Part["kind"]; value: Word[] }> = [
      ...parts,
      ...(c.do === "create" && c.lead.length ? [{ kind: c.what.dated ? ("title" as const) : c.what.forIs === "text" ? ("title" as const) : ("name" as const), value: c.lead }] : []),
    ];
    const last = values
      .map((v) => ({ ...v, from: before.indexOf(v.value[0]!), to: before.lastIndexOf(v.value.at(-1)!) }))
      .filter((v) => v.from >= 0)
      .sort((a, b) => b.to - a.to)[0];
    if (!last) return null;
    const fresh = cut.lead.length ? cut.lead : trimSmall(after);
    const until = before.slice(0, last.from);
    const old = before.slice(last.from);
    const dated = last.kind === "due" || last.kind === "date" || last.kind === "start" || last.kind === "end";
    if (dated) {
      if (isTime(after) && !isDate(after)) {
        const day = old.findIndex((_, k) => k > 0 && isTime(old.slice(k)));
        return [...until, ...(day > 0 ? old.slice(0, day) : old), ...after];
      }
      return isDate(after) || isDate(fresh) || !weak ? [...until, ...after] : null;
    }
    if (last.kind === "phone" || last.kind === "amount" || last.kind === "zip" || last.kind === "quantity" || isNumber(old)) return isNumber(fresh.slice(0, 1)) ? [...until, ...after] : null;
    if (weak) return null;
    if (last.kind === "title") return fresh.length >= last.value.length ? [...until, ...after] : null;
    if (NAMES.has(last.kind) && fresh.length === 1 && last.value.length > 1) {
      // One word put right: the one that starts the same, else the last.
      const k = last.value.findIndex((w) => w.n[0] === fresh[0]!.n[0]);
      const swap = last.value[k < 0 ? last.value.length - 1 : k]!;
      return [...until, ...old.map((w) => (w === swap ? fresh[0]! : w)), ...after.slice(after.indexOf(fresh[0]!) + 1)];
    }
    return [...until, ...after];
  }

  /* ---------------------------------------------------------------- two things in one breath */

  private two(words: Word[], depth: number): Heard | null {
    // "…phone 305 555 0147, save it"
    for (let k = Math.min(4, words.length - 1); k >= 1; k--) {
      const tail = words.slice(-k);
      if (fixedCommand(tail.map((w) => w.n))?.command.do !== "save" || (k === 1 && !/^guard[ae](r)?l[oa]$/.test(tail[0]!.n))) continue;
      const joint = AND.find((p) => at(words, words.length - k - p.length, p));
      const first = this.read(words.slice(0, words.length - k - (joint?.length ?? 0)), depth + 1);
      if (first?.sure && isWriting(first.command)) return this.chain(first, this.plain(tail)!);
    }
    for (let i = 1; i < words.length - 1; i++) {
      const joint = anyAt(words, i, AND);
      if (!joint) continue;
      const rest = words.slice(i + joint.length);
      // Two questions: "how many leads came in today and what do I have tomorrow".
      if (rest.length > 1 && QUESTION.has(rest[0]!.n)) {
        const [one, more] = [words.slice(0, i), rest].map((part) => this.solid(this.plain(part)));
        if (one?.command.do === "answer" && more?.command.do === "answer") return this.chain(one, more);
      }
      if (!rest.length || (!verbAt(rest) && !fixedCommand(rest.map((w) => w.n)))) continue;
      // "Open the invoices and show me the unpaid ones"
      const place = this.plain(words.slice(0, i))?.command;
      const only = place?.do === "go" ? this.solid(this.plain([...rest.slice(0, verbAt(rest)), ...toWords(place.page.names.en[0]!), ...rest.slice(verbAt(rest))])) : null;
      if (only?.command.do === "list" && only.command.filter && !only.command.q && !this.solid(this.plain(rest))) return only;
      // "Go to proposals and create one", "open customers and add one named Smith"
      const made = place?.do === "go" ? this.oneThere(rest, place.page) : null;
      if (made) return made;
      const next = this.solid(this.read(rest, depth + 1));
      if (!next || next.command.do === "ask") continue;
      // "Open the customers and find Martinez": look in that list.
      if (place?.do === "go" && next.command.do === "find") {
        const l = this.catalog.lists.find((x) => x.page === place.page.id);
        if (l?.search) return { ...next, command: { do: "list", page: place.page, list: l, q: next.command.q, open: true } };
      }
      const first = this.solid(this.plain(words.slice(0, i))) ?? this.solid(this.read(words.slice(0, i), depth + 1));
      if (!first || first.command.do === "ask") continue;
      // "Go ahead and save"
      if (first.command.do === "yes") return next;
      const loose = joint.length === 1 && ["and", "y", "also", "tambien"].includes(joint[0]!);
      if (isWriting(first.command)) {
        // In a task's text "and open the permit" is just text.
        if (next.command.do === "fill" || (loose && next.command.do !== "save")) continue;
      } else if (first.free && loose && next.command.do === "press") continue;
      return this.chain(first, next);
    }
    return null;
  }

  /** "…and create one": one of what that page holds. */
  private oneThere(rest: Word[], page: Page): Heard | null {
    const make = verb(
      "create",
      rest.map((w) => w.n),
    );
    const one = make
      ? oneMore(
          rest.map((w) => w.n),
          make.used,
        )
      : 0;
    const what = one ? madeOn(page, this.catalog) : null;
    return what ? this.solid(this.read([...toWords(this.lang === "es" ? "crea" : "create"), ...toWords(what.names.en[0]!), ...rest.slice(make!.used + one)], 3)) : null;
  }

  private chain(first: Heard, next: Heard): Heard {
    const { then = [], ...rest } = next;
    return { ...first, quick: false, then: [...(first.then ?? []), rest, ...then] };
  }

  /* ---------------------------------------------------------------- said or heard differently */

  private *others(words: Word[]): Generator<Word[]> {
    const names = [...this.catalog.pages, ...this.catalog.creates];
    for (const [from, to] of STARTS) {
      if (!at(words, 0, from) || words.length < from.length + (to.whole ? 0 : 1)) continue;
      const rest = words.slice(from.length);
      const next = [...toWords(to.say), ...rest];
      if (!to.make) yield next;
      // "I have a new customer John Smith": only when a kind of record follows.
      else if (this.plain(next)?.command.do === "create") yield next;
      if (!to.make) yield* this.sounding(next, names);
    }
    yield* this.sounding(words, names);
    // "Invoice list", "estimates page"
    if (words.length > 1 && words.length < 5 && !verbAt(words) && /^(list|page|screen|section)$/.test(words.at(-1)!.n)) yield [...toWords("open"), ...words.slice(0, -1)];
    // "A new customer, John Smith"
    if (!verbAt(words) && words.slice(0, 4).some((w) => /^(new|nuevo|nueva)$/.test(w.n))) {
      const next = [...toWords(this.lang === "es" ? "crea" : "create"), ...words];
      if (this.plain(next)?.command.do === "create") yield next;
    }
  }

  /** "How many leaves do we have?" "Who owns me money?": a question about the numbers, with a word heard wrong. */
  private asked(words: Word[]): Heard | null {
    if (words.length < 3 || words.length > 14 || !words.slice(0, 5).some((w) => QUESTION.has(w.n) || /^(number|total|dime)$/.test(w.n))) return null;
    const put = (list: Word[], from: string[][], to: string): Word[] | null => {
      for (let i = 0; i < list.length; i++) {
        const p = anyAt(list, i, from);
        if (p) return [...list.slice(0, i), ...toWords(to), ...list.slice(i + p.length)];
      }
      return null;
    };
    // The words around it first: they are the same in every question.
    let first = words;
    for (const [from, to, when] of ASKED) if (when.test(` ${first.map((w) => w.n).join(" ")} `)) first = put(first, from, to) ?? first;
    for (const next of [...(first === words ? [] : [first]), ...COUNTED.map(([from, to]) => put(first, from, to))]) {
      const h = next && this.solid(this.plain(next));
      if (h && ((h.command.do === "answer" && !h.command.ask.name) || (h.command.do === "count" && !h.command.q))) return h;
    }
    return null;
  }

  /** "…a note call back on Monday", "…many leads do we have": who answers at once loses the first word. Not on a form, where all of it may be meant for a box. A guess: it waits for the whole sentence. */
  private begun(words: Word[]): Heard | null {
    if (words.length < 3 || this.screen.labels().length) return null;
    const lost = LOST.find(([start]) => start.test(words[0]!.n));
    // "The customer John Smith", but not "the customer is angry".
    if (!lost || (lost[2] === "find" && !words.slice(2).every((w) => /^\p{Lu}/u.test(w.o)))) return null;
    const h = this.solid(this.plain([...toWords(lost[1]), ...words]));
    const c = h?.command;
    if (!c) return null;
    return (lost[2] === "find" ? (c.do === "find" || c.do === "list") && c.q : lost[2] === "count" ? c.do === "count" || c.do === "answer" : c.do === "create" || c.do === "add")
      ? { ...h, weak: true }
      : null;
  }

  /** Words that sound like a page's name: "costumers", "lids", "pro jets". */
  private *sounding(words: Word[], names: Array<{ names: Names }>): Generator<Word[]> {
    const from = verbAt(words, ["open", "create", "find"]);
    if (!from) return;
    const known = soundsOf(names);
    for (let i = from; i < Math.min(words.length, from + 4); i++)
      for (const size of [2, 1, 3]) {
        const part = words.slice(i, i + size);
        if (part.length < size || (size === 1 && (common(part[0]!.n) || part[0]!.n.length < 3))) continue;
        const joined = part.map((w) => w.n).join("");
        const hit = known.exact.get(part.map((w) => w.n).join(" ")) ?? known.near(joined);
        if (!hit) continue;
        const next = [...words.slice(0, i), ...toWords(hit), ...words.slice(i + size)];
        // A guess at one word is enough: not also a name to look for.
        const c = this.plain(next)?.command;
        if (c && !(c.do === "list" && c.q)) yield next;
      }
  }
}

const AND = list("and then,and after that,after that,then,and also,also,and,y luego,y despues,luego,despues,y despues de eso,y entonces,entonces,y tambien,tambien,y");
const QUESTION = new Set("how hows what whats who when which are is do any cuanto cuanta cuantos cuantas quien quienes que cual cuales cuando como hay tengo".split(" "));
/** How a sentence goes on, the word that is gone, and what it has to be then. */
const LOST: Array<[RegExp, string, "make" | "count" | "find"]> = [
  [/^(a|an|new|note|reminder)$/, "add", "make"],
  [/^(un|una|nuevo|nueva|nota|recordatorio)$/, "agrega", "make"],
  [/^many$/, "how", "count"],
  [/^the$/, "open", "find"],
  [/^(el|la)$/, "abre", "find"],
];
const isWriting = (c: Command) => c.do === "fill" || c.do === "alter" || c.do === "create" || ((c.do === "edit" || c.do === "add") && c.parts.length > 0);

/** The start of a sentence, as it is heard or said, and what it stands for. */
type Start = { say: string; make?: boolean; whole?: boolean };
const STARTS: Array<[string[], Start]> = (
  [
    ["hope in,hoping,a pen,oh pen,opened,opening,opens,open in,o pen,openly", { say: "open" }],
    ["shoe me,shoe,shows me,shore me,so me,sure me,showed me,should me,show my", { say: "show me" }],
    ["got to,god to,good to,go do,goat to,gotta,going to,goes to,go two,go too", { say: "go to" }],
    ["at a,ad a,had a,and a,add the,at the,at,ad,had,adding,added,out a", { say: "add a" }],
    ["great a,great,creed a,creed,creative a,creator,crate a,crate,creates a,creates,created a,created,creating a,creating,cream a,credit a,correct a,treat a,grade a,crea a", { say: "create a" }],
    ["fine,fined,finds,mind,finding,phone the,find a", { say: "find" }],
    ["habre,abrir,obre,hambre,ave,hable,abro,abriendo,abren,abria", { say: "abre" }],
    ["muestro,muestran,maestra me,maestra,muestreme,mostrando,muestralo", { say: "muestra" }],
    ["cria,grea,creo,creando,creer,crear a,crean,real", { say: "crea" }],
    ["busque,buscando,buzca,busko,boss ca,estoy buscando a,estoy buscando,ando buscando,ando buscando a,busca a", { say: "busca" }],
    ["im looking for,i am looking for,were looking for,looking for,i cant find,i want to find,help me find,do we have a customer called,do you have", { say: "find" }],
    ["say fit,save eat,safety,save ed,safe eat,save feet,save hit,same it,save it now,save it please,saving,please save", { say: "save it", whole: true }],
    ["aguardalo,guarda lo,aguarda,guardado,guardarlo,guardar lo,agua dalo,guardemos", { say: "guardalo", whole: true }],
    ["cancer,council,cancelled,canceled", { say: "cancel", whole: true }],
    [
      "i need a,i need an,i need,we need a,we need,i have a,i have an,i have,we have a,we have,i got a,i got,we got a,we got,theres a,there is a,ive got a,here is a,heres a,just got a,we just got a,i just got a,just got,put in a,open a,open up a,start a,do a,can i get a,get me a",
      { say: "create a", make: true },
    ],
    [
      "necesito un,necesito una,necesito,tengo un,tengo una,tengo,tenemos un,tenemos una,tenemos,hay un,hay una,llego un,llego una,me llego un,abre un,abre una,abreme un,quiero un,quiero una,hagamos un,hagamos una,saca un,saca una,ocupo un,ocupo una,ponme un,ponme una,pon un,pon una,apuntame un,apuntame una,me llego un,nos llego un,nos llego una,entro un",
      { say: "crea un", make: true },
    ],
    [
      "are there any,are there,is there any,is there,do we have any,do we have,do i have any,do i have,have we got,which,what,whats,what are the,what are my,how many,how are the,whats up with the,who has,tell me the,tell me about the,check on the,i dont see the",
      { say: "show me the" },
    ],
    ["hay,tenemos,tengo,cuales,cuales son las,cuales son los,que,cuantas,cuantos,cuales de las,dime las,dime los,no veo las,no veo los,como van las,como van los", { say: "muestra las" }],
  ] as Array<[string, Start]>
)
  .flatMap(([from, to]) => list(from).map((f): [string[], Start] => [f, to]))
  .sort((a, b) => b[0].length - a[0].length);

/** The same for questions, where the words around them leave no doubt. Longest first. */
const COUNTED: Array<[string[][], string]> = (
  [
    ["leaves,leave,lids,lid,leeds,leagues,league,needs,reads,leaps,leap,leafs,leaf,leaks,liz,lease,leans,lights,deeds,lit,lied,lives,lits,lideres,lines,legs,led,ladies", "leads"],
    ["costumers,costumer,custom mers,custom ours,customs,custom is,custom,consumers,consumer,custody", "customers"],
    ["in voices,in voice is,in voice,invoice is,and voices,voices,voice,in boys", "invoices"],
    ["pro jets,pro jet,projets,project is", "projects"],
    ["taxes,tax,tacks,desks,casks,tusks,tests,texts", "tasks"],
    ["beads,beats,bits,beds", "bids"],
    ["as to mates,s to mates,estimate is,ultimates,s mates", "estimates"],
    ["a pointments,a pointment,appointment is,ointments", "appointments"],
    ["fracturas,texturas,facturas es,factura es", "facturas"],
    ["respectos,prospecto es,proyecto es,perspectivas", "prospectos"],
    ["clientes es,cliente es,el cliente es", "clientes"],
    ["sitas,cintas,quitas", "citas"],
  ] as Array<[string, string]>
).map(([from, to]) => [list(from), to]);
const ASKED: Array<[string[][], string, RegExp]> = (
  [
    [
      "how menu,how mini,how minnie,how manny,how men,how money,how meaning,how may,how many of the,home many,hominy,who many,how mannie",
      "how many",
      / (?:how|home|hominy|who) (?!much|many (?!of ))/,
    ],
    ["owns,always,ohs,oh is,oz,hose,owe is,all is,oath,oats", "owes", /^ (?:tell me |show me )?who .* (?:me|us)\b/],
    ["many,monkey,mummy,manny", "money", / owes? (?:me|us) /],
  ] as Array<[string, string, RegExp]>
).map(([from, to, when]) => [list(from), to, when]);

/** What browsers write for the CRM's words, when it sounds too different for the rule below. */
const LIKE: Record<string, string> = Object.fromEntries(
  [
    "tasks=taxes,tax,desks,tacks,test,tests,tasks is,text",
    "leads=leaves,leans,leagues,lights,needs,leaf",
    "lead=leave,leaf,lit,lee,lead a,leap,lied,need",
    "task=tax,desk,tusk,ask,cast,cask",
    "customers=consumers,customs,custom is",
    "customer=consumer,custom",
    "invoices=in boys,and voices,in voice is,voice is,boys is",
    "estimates=as to mates,estimate is,ultimates",
    "estimate=ultimate,as to mate",
    "expenses=expensive,spences,expense is",
    "expense=expensive,extent",
    "projects=products is,progress",
    "calendar=colander,calender,kalendar",
    "invoice=voice,in boys",
    "clientes=clientes es,cliente es,el cliente es",
    "gastos=gatos,pastos,cactus",
    "tareas=carreras,areas,tarifas",
    "prospectos=proyecto es,prospecto es,respectos",
    "facturas=facturas es,fracturas,texturas",
    "cita=sita,cinta,quita",
    "presupuestos=supuestos,pre supuestos",
  ]
    .map((l) => l.split("="))
    .flatMap(([to, from]) => from!.split(",").map((f) => [f, to!])),
);

/** How a word sounds, roughly, in both languages: "costumers" and "customers" are the same. */
export function sound(word: string): string {
  const s = word
    .replace(/ph/g, "f")
    .replace(/gh/g, "")
    .replace(/sh|ch/g, "x")
    .replace(/ck/g, "k")
    .replace(/qu/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c|q/g, "k")
    .replace(/x(?=[aeiou]|$)/g, "x")
    .replace(/z/g, "s")
    .replace(/v/g, "b")
    .replace(/g(?=[ei])/g, "j")
    .replace(/h/g, "");
  const first = /^[aeiouy]/.test(s) ? "a" : "";
  return first + s.replace(/[aeiouyw]/g, "").replace(/(.)\1+/g, "$1");
}

type Known = { exact: Map<string, string>; near: (word: string) => string | null };
const heardAs = new WeakMap<object, Known>();
function soundsOf(names: Array<{ names: Names }>): Known {
  const key = names[0] ?? names;
  const made = heardAs.get(key);
  if (made) return made;
  const all = new Map<string, string>();
  const own = new Set<string>();
  for (const { names: n } of names)
    for (const name of [...n.en, ...n.es]) {
      const p = plain(name);
      own.add(p);
      const s = sound(p.replace(/ /g, ""));
      if (s.length > 2 && !all.has(s)) all.set(s, name);
    }
  // A word that is itself a page here ("Taxes") is not a mistake.
  const exact = new Map(Object.entries(LIKE).filter(([from]) => !own.has(from)));
  const known: Known = {
    exact,
    near(word) {
      const s = sound(word);
      const same = all.get(s);
      if (same && (s.length > 3 || plain(same)[0] === word[0])) return same;
      if (s.length < 5) return null;
      for (const [k, name] of all) if (Math.abs(k.length - s.length) <= 1 && k[0] === s[0] && oneApart(k, s)) return name;
      return null;
    },
  };
  heardAs.set(key, known);
  return known;
}
function oneApart(a: string, b: string): boolean {
  if (a.length > b.length) [a, b] = [b, a];
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.length === b.length ? a.slice(i + 1) === b.slice(i + 1) : a.slice(i) === b.slice(i + 1);
}

/* ------------------------------------------------------------------ "did you mean…?" */

/** Up to three commands that come close, for words nobody understood. */
export function guesses(text: string, catalog: Catalog, lang: Lang): Array<{ name: string; make: boolean; heard: Heard }> {
  const words = clean(toWords(text)).filter((w) => !isSmall(w.n) && w.n.length > 2);
  if (!words.length || words.length > 9) return [];
  // Talk among people is not a command: without "open", "show", "new"… only a short phrase, or a page's full name, counts.
  const asks = verbAt(toWords(text), VERBS) > 0;
  const loose = asks || toWords(text).length <= 4;
  const make = verbAt(toWords(text), ["create"]) > 0 || words.some((w) => /^(new|nuevo|nueva)$/.test(w.n));
  const speak = languageOf(
    words.map((w) => w.n),
    lang,
  );
  const score = (names: Names) => {
    let top = 0;
    if (!loose)
      return [...names.en, ...names.es].some(
        (name) =>
          name.length > 4 &&
          !common(plain(name)) &&
          plain(name)
            .split(" ")
            .every((part) => words.some((w) => w.n === part)),
      )
        ? 1
        : 0;
    for (const name of [...names.en, ...names.es])
      for (const part of plain(name).split(" ")) {
        if (isSmall(part) || part.length < 4) continue;
        for (const w of words) if (!common(w.n)) top = Math.max(top, near(w.n, part));
        for (const w of words) if (w.n === part) top = 1;
      }
    return top;
  };
  const heard = (command: Command): Heard => ({ command, lang: speak, quick: false, free: false, sure: true });
  const found = [
    ...catalog.pages.map((p) => ({ s: score(p.names) - (make ? 0.15 : 0), name: p.names[speak][0] ?? p.names.en[0]!, make: false, heard: heard({ do: "go", page: p }) })),
    ...(loose ? catalog.creates : []).map((c) => ({
      s: score(c.names) - (make ? 0 : 0.15),
      name: c.names[speak][0] ?? c.names.en[0]!,
      make: true,
      heard: heard({ do: "create", what: c, lead: [], parts: [] }),
    })),
  ];
  return found
    .filter((g) => g.s >= (asks ? 0.6 : 0.7))
    .sort((a, b) => b.s - a.s)
    .slice(0, 3)
    .map(({ name, make: m, heard: h }) => ({ name, make: m, heard: h }));
}

/** Shared pairs of letters, 0–1, a little higher when both start or sound the same. */
function near(a: string, b: string): number {
  if (a === b) return 1;
  const pairs = (w: string) => Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2));
  const left = pairs(b);
  let same = 0;
  for (const p of pairs(a)) {
    const i = left.indexOf(p);
    if (i >= 0) {
      same++;
      left.splice(i, 1);
    }
  }
  return Math.min(0.98, (2 * same) / (a.length + b.length - 2) + (a[0] === b[0] ? 0.1 : 0) + (sound(a) === sound(b) ? 0.3 : 0));
}
