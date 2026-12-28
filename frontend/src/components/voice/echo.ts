/**
 * Voice commands, part 20: its own voice in the microphone. The microphone stays open while the CRM
 * speaks, so people can cut in at any time, and most computers then hear their own loudspeaker. Here
 * the CRM's words are told from the person's, also when both speak at once.
 */
import { alike, plain, type Lang } from "./words";

/** Words, and when each of them was said. */
export type Line = { lang: Lang; text: string; times?: number[] };
/** A line of the CRM itself. `to` is 0 while it is being said. */
type Own = { lang: Lang; words: string[]; from: number; to: number; times: number[] };

/** What the CRM is saying now, and what it said last. */
export class Echo {
  now: Own | null = null;
  private lines: Own[] = [];

  clear() {
    this.now = null;
    this.lines = [];
  }
  /** It starts to say this, or is done (null). Gives back the line that is over. */
  saying(what: Line | null): Own | null {
    const at = performance.now();
    const last = this.now;
    if (last) last.to = at;
    this.now = what && { lang: what.lang, words: what.text.split(/\s+/), from: at, to: 0, times: [] };
    if (this.now) this.lines = [...this.lines.slice(-3), this.now];
    return last;
  }
  /** It is at this part of the line now. Not every voice tells, and then it may be further already. */
  reached(part: number, sure = false) {
    const { now } = this;
    if (!now) return;
    const letters = now.words.join(" ").length * part * (sure ? 1 : 1.15) + (sure ? 0 : 34);
    let at = now.words.slice(0, now.times.length).reduce((sum, w) => sum + w.length + 1, 0);
    while (now.times.length < now.words.length && at < letters) {
      at += now.words[now.times.length]!.length + 1;
      now.times.push(performance.now());
    }
  }
  /** When it was silent again: 0 when it said nothing yet. */
  get over() {
    return this.lines.at(-1)?.to ?? 0;
  }
  /** What it said since then, as far as it got. */
  since(time: number): Line[] {
    return this.lines.flatMap(({ lang, words, times, to }) => {
      const first = times.findIndex((_, i) => (times[i + 1] ?? (to || Infinity)) > time);
      return first < 0 ? [] : [{ lang, text: words.slice(first, times.length).join(" "), times: times.slice(first) }];
    });
  }
}

/* ------------------------------------------------------------------ comparing words */

const NUMBER = new Map(
  ["one uno una", "two dos", "three tres", "four cuatro", "five cinco", "six seis", "seven siete", "eight ocho", "nine nueve", "ten diez"].flatMap((all, i) =>
    all.split(" ").map((w) => [w, String(i + 1)] as const),
  ),
);
type Piece = { w: string; /** Which word of the text it is from. */ at: number; /** When it was said, or came in. */ time?: number };
/** "305-555" is heard for "3 0 5, 5 5 5": numbers are compared digit by digit. */
export const pieces = (text: string): Piece[] =>
  text.split(/\s+/).flatMap((word, at) =>
    plain(word)
      .split(" ")
      .filter(Boolean)
      .map((w) => NUMBER.get(w) ?? w)
      .flatMap((w) => (/^\D?[\d.,-]+$/.test(w) ? (w.match(/\d/g) ?? []) : [w]))
      .map((w) => ({ w, at })),
  );
const same = (a: string, b: string) => a === b || alike(a, b) >= 0.75;
/** Both with their times: what came in before the CRM said it was not the CRM. */
const timed = (heard: string, spoken: string, came: number[] = [], said: number[] = []): [Piece[], Piece[]] => [
  pieces(heard).map((p, i) => ({ ...p, time: came[Math.min(i, came.length - 1)] })),
  pieces(spoken).map((p) => ({ ...p, time: said[p.at] })),
];
const echoed = (heard: Piece, own: Piece) => same(heard.w, own.w) && !(own.time! > heard.time! + 60);

/** How it goes on from the piece before: the same word or another one (0), one more was heard (1), one was not heard (2). */
type Way = { score: number; hits: number; by: 0 | 1 | 2 };
/** The best way to lay the first heard words along the first spoken ones, for every pair of lengths. */
function lay(h: Piece[], s: Piece[]) {
  const more = (way: Way, score: number, by: Way["by"], hits = 0): Way => ({ score: way.score + score, hits: way.hits + hits, by });
  const rows: Way[][] = [Array.from({ length: s.length + 1 }, (_, i) => ({ score: i * -0.05, hits: 0, by: 2 as const }))];
  let best = { score: 0, hits: 0, j: 0, i: 0 };
  for (let j = 1; j <= h.length; j++) {
    const row = rows[j - 1]!;
    const now: Way[] = [more(row[0]!, -0.6, 1)];
    for (let i = 1; i <= s.length; i++) {
      const hit = echoed(h[j - 1]!, s[i - 1]!);
      const ways = [more(row[i - 1]!, hit ? 1 : -0.4, 0, hit ? 1 : 0), more(row[i]!, -0.6, 1), more(now[i - 1]!, -0.05, 2)];
      now[i] = ways.reduce((a, b) => (b.score > a.score ? b : a));
      if (hit && now[i]!.score >= best.score) best = { ...now[i]!, j, i };
    }
    rows.push(now);
  }
  return { rows, best };
}

type Left = {
  /** The words that are not the CRM's. */ rest: string;
  /** They can still be a misheard end of its words: "…when it is bright" for "…when it is right". */ doubt: boolean;
  /** All of its words were heard, up to the last one. */ whole: boolean;
  /** So many of them. */ hits: number;
};
/** What is left of the words that were heard after taking out what the CRM itself was saying. `came`, `said`: when the pieces came in, and when the words were said. */
export function withoutEcho(heard: string, spoken: string, came?: number[], said?: number[]): Left {
  const [h, s] = timed(heard, spoken, came, said);
  const { best } = lay(h, s);
  // "Last name Smith" shares a word with "First name, John": that is a person, not an echo.
  if (best.hits < best.j * 0.6 || !best.j) return { rest: heard, doubt: false, whole: false, hits: best.hits };
  const rest = heard.split(/\s+/).slice(h[best.j - 1]!.at + 1);
  return { rest: rest.join(" "), doubt: rest.length > 0 && h.length - best.j <= s.length - best.i, whole: best.i === s.length, hits: best.hits };
}

/** A whole sentence by itself: nothing that comes after it belongs to it. */
export const ALONE =
  /^(?:(?:ok|okay|muchas|mil|great|perfect|perfecto|yes|si|no) )*(?:thanks|thank you|gracias|ok|okay|vale|yes|yeah|yep|si|louder|softer|quieter|slower|faster|repeat that|say that again|repite|repitelo|mas (?:alto|bajo|fuerte|despacio|lento|rapido)|wait|espera)(?: (?:so|very) much)?$/;

/** How much two pieces of sound look the same in letters, 0 to 1. */
function near(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let j = 1; j <= a.length; j++) {
    const now = [j];
    for (let i = 1; i <= b.length; i++) now[i] = Math.min(row[i - 1]! + (a[j - 1] === b[i - 1] ? 0 : 1), row[i]! + 1, now[i - 1]! + 1);
    row = now;
  }
  return 1 - row[b.length]! / Math.max(1, a.length, b.length);
}

/** Here the CRM's own sentence goes on: "open the invoices" "are overdue", but "las facturas" "vencidas". */
const GOES_ON = /^(is|are|was|were|has|have|for|from|on|of|with|and|or|by|esta|estan|es|son|fue|hay|tiene|tienen|por|de|en|con|y|o|a|\W?\d.*)$/;
/**
 * Somebody speaks over the CRM, and the words of both are mixed: "Customers owe you open the invoices are overdue".
 * What that person may have said, the most likely first. Whoever asks has to check that it is a clear command.
 */
export function spokenOver(heard: string, spoken: string, came?: number[], said?: number[]): string[] {
  const [h, s] = timed(heard, spoken, came, said);
  const { rows } = lay(h, s);
  // Which spoken word every heard one is, from the end back to the start.
  const is: number[] = h.map(() => -1);
  let i = rows[h.length]!.reduce((top, way, at, row) => (way.score > row[top]!.score ? at : top), 0);
  for (let j = h.length; j > 0;) {
    const { by } = rows[j]![i]!;
    if (by === 0 && echoed(h[j - 1]!, s[i - 1]!)) is[j - 1] = i - 1;
    if (by !== 2) j--;
    if (by !== 1) i--;
  }
  // "Open in" for "Opening": only heard badly.
  for (let from = 0; from < h.length; from++) {
    if (is[from]! >= 0) continue;
    let to = from;
    while (to < h.length && is[to]! < 0) to++;
    const first = from ? is[from - 1]! + 1 : 0;
    const letters = (all: Piece[]) => all.map((p) => p.w).join("");
    const own = letters(s.slice(first, to < h.length ? is[to]! : first + to - from + 1));
    if (own && near(letters(h.slice(from, to)), own) >= 0.6) is.fill(first, from, to);
    from = to;
  }
  const texts = heard.split(/\s+/);
  const theirs = texts.map((_, at) => {
    const all = h.flatMap((p, k) => (p.at === at ? [is[k]! < 0] : []));
    return all.length > 0 && all.filter(Boolean).length * 2 > all.length;
  });
  const end = theirs.lastIndexOf(true) + 1;
  const out = new Set<string>();
  // More than half of it is not the CRM's, or half when nothing came after it.
  const add = (ats: number[]) => {
    const share = ats.filter((at) => theirs[at]).length * 2 - ats.length;
    if (ats.length > 1 && (share > 0 || (!share && ats.at(-1) === texts.length - 1))) out.add(ats.map((at) => texts[at]).join(" "));
  };
  // It begins with a word that is not the CRM's, and may end with a few that it was just saying, too.
  const after = texts.slice(end, end + 3);
  const same = after.findIndex((w) => GOES_ON.test(plain(w)));
  const likely = same < 0 ? after.length : same;
  const ends = [...Array.from({ length: likely + 1 }, (_, i) => likely - i), ...Array.from({ length: after.length - likely }, (_, i) => likely + 1 + i)];
  for (const from of theirs.flatMap((yes, at) => (yes && !theirs[at - 1] ? [at] : [])).slice(-5)) {
    const all = texts.map((_, at) => at).slice(from, end);
    const only = all.filter((at) => theirs[at]);
    // "Gracias proyecto": the second word is the next one of the CRM.
    const alone = only.map((at) => texts[at]).join(" ");
    if (ALONE.test(plain(alone))) {
      out.add(alone);
      continue;
    }
    for (const more of ends) {
      const tail = Array.from({ length: more }, (_, k) => end + k);
      if ((all.length - only.length) * 3 <= all.length) add([...all, ...tail]);
      add([...only, ...tail]);
    }
  }
  return [...out];
}
