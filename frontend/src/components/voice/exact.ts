/**
 * Voice commands, part 23: what stands on the screen, word for word. "What is it about roof leak", "clear the permit
 * number", "uncheck hide from customer": on a form the label goes before anything else those words could mean.
 * And changing what is written already: "delete the last word", "replace Monday with Tuesday". Pure code.
 */
import { anyAt, at, CLEAR, isAt, list, readForm, spot, THE, WRITE, type Field, type Form, type FormCommand, type Reading } from "./form";
import { ways } from "./fields";
import { isSmall, matchName, ordinal, readNumber, say, type Word } from "./words";

const PLEASE = /^(and|then|now|so|ok|okay|please|also|y|luego|ahora|entonces|tambien)$/;
const lead = (words: Word[]) => {
  let out = words;
  while (out.length > 1 && PLEASE.test(out[0]!.n)) out = out.slice(1);
  return out;
};
const the = (words: Word[]) => (words.length > 1 && THE.has(words[0]!.n) ? words.slice(1) : words);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((w, i) => w === b[i]);
const big = (list: string[]) => list.filter((w) => !isSmall(w));

/* ------------------------------------------------------------------ check boxes */

const ON = list(
  "turn on,switch on,check,check off,tick,tick off,enable,activate,mark,select,choose,click,click on,press,tap,tap on,yes to,yes,put a check on,put a check in,put a check mark on,put a check mark in,put a tick on," +
    "activa,activar,marca,marcar,prende,prender,enciende,encender,habilita,habilitar,selecciona,seleccionar,haz clic en,si,pon una marca en,pon la marca en,palomea",
);
/** "On check" and "and check" are what browsers write for "uncheck". */
const OFF = list(
  "turn off,switch off,uncheck,un check,on check,unchecked,untick,un tick,deselect,de select,unselect,un select,disable,deactivate,unmark,un mark,take off,take the check off,take the check mark off,remove the check from,remove the check mark from,remove the tick from,clear,do not,dont,no,not," +
    "desactiva,desactivar,desmarca,desmarcar,quita,quitar,apaga,apagar,deshabilita,deshabilitar,quita la marca de,quitale la marca a,sin,no",
);
const TAIL = /^(on|off|yes|no|si|activado|activada|desactivado|desactivada|prendido|apagado)$/;
const TAIL_OFF = /^(off|no|desactivado|desactivada|apagado)$/;

/** "Turn off show on table", "uncheck hide from customer", "send a reminder off". Only for a check box with that name. */
function readTick(raw: Word[], form: Form): Reading | null {
  const checks = form.fields.filter((f) => f.type === "check" && f.label.length);
  if (!checks.length) return null;
  // "Turn on create for invoices", "invoices create off": in a table every row has the same boxes.
  const key = (list: string[]) =>
    big(list)
      .map((w) => w.replace(/s$/, ""))
      .sort()
      .join(" ");
  const rows = new Map(checks.filter((f) => f.section?.length).map((f) => [key([...f.section!, ...f.label]), f]));
  const named = (words: Word[], loose: boolean): Field | null => {
    const cell = rows.get(key(words.map((w) => w.n).filter((w) => !/^(for|of|in|on|para|de|en)$/.test(w))));
    if (cell) return cell;
    for (const said of [words, the(words)]) {
      const n = said.map((w) => w.n);
      const hit = checks.find((f) => same(f.label, n)) ?? checks.find((f) => ways(n).some((w) => same(big(w), big(f.label)) && big(w).length > 0));
      if (hit) return hit;
    }
    if (!loose) return null;
    // A word more or less, when only one of them comes close.
    const near = checks
      .map((f) => ({ f, s: Math.max(...ways(the(words).map((w) => w.n)).map((w) => matchName(w, f.label))) }))
      .filter((x) => x.s >= 0.88)
      .sort((a, b) => b.s - a.s);
    return near[0] && (!near[1] || near[0].s - near[1].s > 0.1) ? near[0].f : null;
  };
  const tick = (f: Field, on: boolean): Reading => ({
    command: { do: "check", words: f.label, said: f.label.join(" "), on, ...(rows.size && f.section?.length ? { in: f.section } : {}) },
    sure: true,
  });
  // "Mark as done" is the name of one itself.
  const whole = named(raw, false);
  if (whole) return tick(whole, true);
  const last = raw.at(-1)!.n;
  const cut = raw.length > 1 && TAIL.test(last) ? raw.slice(0, -1) : null;
  const before = cut?.at(-1)?.n ?? "";
  const body = cut && (cut.length > 1 && /^(to|is|a|esta|as)$/.test(before) ? cut.slice(0, -1) : cut);
  for (const [verbs, on] of [
    [OFF, false],
    [ON, true],
  ] as const)
    for (const verb of verbs) {
      if (!at(raw, 0, verb) || raw.length === verb.length) continue;
      const f = named(
        raw.slice(verb.length),
        verb.length > 1 || /^(uncheck|untick|check|tick|enable|disable|activate|deactivate|desactiva|desmarca|activa|marca|quita|apaga|prende|enciende)$/.test(verb[0]!),
      );
      if (f) return tick(f, on);
    }
  // "Billable off", "set billable to no"
  if (!body) return null;
  const set = anyAt(body, 0, [["turn"], ["switch"], ...WRITE]);
  const f = named(body, false) ?? (set && set.length < body.length ? named(body.slice(set.length), false) : null);
  return f && tick(f, !TAIL_OFF.test(last));
}

/* ------------------------------------------------------------------ boxes */

/** Words that begin a command: a label of one such word is no sign yet. */
const VERBS =
  /^(open|show|find|search|call|send|print|edit|delete|remove|save|close|go|start|stop|next|back|note|notes|type|set|mark|add|new|total|abre|busca|llama|envia|nuevo|nueva|guarda|cierra)$/;

/** A sentence that starts with the whole name of a box on the screen. Null when it does not. */
export function readExact(said: Word[], form: Form): Reading | null {
  if (!form.fields.length || !said.length) return null;
  const raw = lead(said);
  const tick = readTick(raw, form);
  if (tick) return tick;
  const dictating = form.chosen && !form.chosen.soft && form.fields.find((f) => isAt(form.chosen, f))?.type === "long";
  const named = (words: Word[]) =>
    form.fields
      .filter((f) => f.type !== "radio" && f.type !== "check" && f.label.length > 0 && at(words, 0, f.label))
      .filter((f) => f.label.length > 1 || (form.busy && !dictating && words.length > 1 && !VERBS.test(f.label[0]!)))
      .sort((a, b) => b.label.length - a.label.length)[0] ?? null;
  const read = (words: Word[]) => {
    const r = readForm(words, form);
    return r && ["fill", "focus", "empty"].includes(r.command.do) && !r.lead ? { ...r, sure: true } : null;
  };
  if (named(raw)) return read(raw);
  if (named(the(raw))) return read(the(raw));
  const clear = anyAt(raw, 0, CLEAR);
  if (clear && clear.length < raw.length)
    for (const rest of [raw.slice(clear.length), the(raw.slice(clear.length))]) {
      const f = named(rest) ?? (rest.length === 1 && form.busy ? form.fields.find((x) => same(x.label, [rest[0]!.n]) && x.type !== "radio") : undefined);
      if (f && f.label.length === rest.length) return { command: { do: "empty", ...spot(f) }, sure: true };
    }
  const write = anyAt(raw, 0, WRITE);
  if (write && write.length < raw.length) {
    const rest = raw.slice(write.length);
    if (named(rest)) return read(raw);
    if (named(the(rest))) return read(raw);
  }
  return null;
}

/* ------------------------------------------------------------------ changing what is written */

const CUT =
  /^(?:please )?(?:delete|remove|erase|take out|take away|cut|cut out|drop|scratch|borra|borrar|elimina|eliminar|quita|quitar)(?: the| that| las| los| la| el)? (?:(?:last|ultim[oa]s?)(?: (\w+))?|(\w+) (?:last|ultim[oa]s)) (letter|character|word|sentence|line|letra|caracter|palabra|frase|oracion|linea)(?:s|es)?(?: (?:of|from|in|de|del|en) (.+))?$/;
const ONE_BACK = /^(?:backspace|delete that word|erase that word|remove that word|borra esa palabra|quita esa palabra)$/;
const LINE =
  /^(?:(?:start |begin |go to )?(?:a |the )?(?:new|next) (?:line|paragraph)|line break|(?:empieza |empezar )?(?:una |otra )?(?:nueva linea|linea nueva|otra linea|nuevo renglon|nuevo parrafo|parrafo nuevo)|punto y aparte)$/;
const WIPE = new Set(
  (
    "clear the form,clear this form,clear the whole form,clear everything,clear all,clear all of it,clear all the fields,clear all fields,clear all the boxes,clear every field,clear it all,empty the form,empty everything,empty all the fields,erase everything,erase it all,erase all,erase the form,erase the whole form,erase all the fields,delete everything,delete all the fields,remove everything,wipe the form,wipe everything,reset the form,reset form,reset everything,start over,start again,start from scratch,start from the beginning,begin again," +
    "borra todo,borralo todo,borrar todo,borra el formulario,borra todo el formulario,borra todos los campos,borra todas las casillas,limpia todo,limpia el formulario,limpia todo el formulario,limpia todos los campos,vacia todo,vacia el formulario,vacia todos los campos,quita todo,empieza de nuevo,empezar de nuevo,empezamos de nuevo,empieza otra vez,empezar otra vez,empieza desde cero,empezar desde cero,comienza de nuevo,volver a empezar,vuelve a empezar"
  ).split(","),
);
const UNIT: Record<string, "letter" | "word" | "sentence"> = {
  letter: "letter",
  character: "letter",
  letra: "letter",
  caracter: "letter",
  word: "word",
  palabra: "word",
  sentence: "sentence",
  line: "sentence",
  frase: "sentence",
  oracion: "sentence",
  linea: "sentence",
};

/** "Delete the last two words", "replace Monday with Tuesday", "new line", "start over". Null when nothing is being written. */
export function readRewrite(said: Word[], form: Form): FormCommand | null {
  const raw = lead(said);
  const n = raw.map((w) => w.n);
  const text = n.join(" ");
  if (!form.fields.length) return null;
  if (form.busy && WIPE.has(text)) return { do: "wipe" };
  const here = form.fields.find((f) => isAt(form.chosen ?? form.last, f));
  const boxOf = (words: Word[]) => {
    const f = [words, the(words)].flatMap((w) =>
      form.fields.filter(
        (x) =>
          same(
            x.label,
            w.map((y) => y.n),
          ) || ways(w.map((y) => y.n)).some((y) => same(y, x.label)),
      ),
    )[0];
    return f && spot(f);
  };
  if (here && ONE_BACK.test(text)) return { do: "rewrite", cut: n[0] === "backspace" ? "letter" : "word", n: 1, ...spot(here) };
  const cut = CUT.exec(text);
  // On an invoice "the last line" is one of its items.
  if (cut && !(/^line/.test(cut[3]!) && here?.type !== "long")) {
    const to = cut[4] ? boxOf(raw.slice(-cut[4].split(" ").length)) : here && spot(here);
    const many = cut[1] ?? cut[2];
    const count = many ? (readNumber([many])?.value ?? ordinal(many)) : 1;
    return to && count && count < 60 ? { do: "rewrite", cut: UNIT[cut[3]!]!, n: count, ...to } : null;
  }
  if (here?.type === "long" && LINE.test(text)) return { do: "rewrite", line: true, ...spot(here) };
  // "Replace Monday with Tuesday". "Replace the phone with 305…" is about a box.
  if (here && /^(replace|substitute|swap|reemplaza|reemplazar|sustituye|sustituir)$/.test(n[0]!)) {
    const by = n.findIndex((w, i) => i > 1 && /^(with|by|for|por|con)$/.test(w));
    const from = by > 0 ? raw.slice(1, by) : [];
    const to = raw.slice(by + 1);
    if (from.length && to.length) {
      const box = boxOf(from);
      // "Replace the shingles with metal" is a note, unless that is what the note says already.
      if (!box && swapped(here.text ?? "", say(from), "") === null) return here.type === "long" ? null : { do: "rewrite", from, to, ...spot(here) };
      return box
        ? { do: "fill", parts: [{ label: box.label, ...(box.in ? { in: box.in } : {}), kind: form.fields.find((f) => isAt(box, f))?.kind, value: to }] }
        : { do: "rewrite", from, to, ...spot(here) };
    }
  }
  return null;
}

/** What is left of a text without its last letters, words or sentences. */
export function shorter(text: string, unit: "letter" | "word" | "sentence", count: number): string {
  let out = text.trimEnd();
  for (let i = 0; i < count && out; i++) {
    if (unit === "letter") out = out.slice(0, -1);
    else if (unit === "word") out = out.replace(/\s*\S+$/u, "");
    else {
      const body = out.replace(/[.!?…]+$/u, "");
      const end = Math.max(body.lastIndexOf(". "), body.lastIndexOf("! "), body.lastIndexOf("? "), body.lastIndexOf("\n"));
      out = end < 0 ? "" : body.slice(0, end + 1);
    }
  }
  return out.trimEnd();
}
/** The same words, however they are written there: "monday" for "Monday". Null when they are not in it. */
export function swapped(text: string, from: string, to: string): string | null {
  const safe = from
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("[\\s,;:.-]+");
  const is = new RegExp(`(?<![\\p{L}\\p{N}])${safe}(?![\\p{L}\\p{N}])`, "giu");
  if (!is.test(text)) return null;
  return text.replace(is, (old) => (/^\p{Lu}/u.test(old) ? to.charAt(0).toUpperCase() + to.slice(1) : to));
}
