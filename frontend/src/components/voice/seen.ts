/**
 * Voice commands: what is on the screen, by the name people see. "Click on Maria Lopez", "the arrow next to Maria Lopez",
 * "the status dropdown", also when the browser wrote the name the way it sounds. (The same file runs in every CRM.)
 */
import { ways } from "./fields";
import { base, buttons, findButtons, guarded, inRow, labelOf, nameOf, pressable, pressIt, reach, rows, shown, until, type Box, type Press } from "./hands";
import { asNames } from "./names";
import { matchName, plain, soundsLike, toWords, words } from "./words";

const page = () => document.querySelector<HTMLElement>("main") ?? document.body;

/* ------------------------------------------------------------------ words that only say where */

const THING =
  "(?:(?:little|small|down|drop ?down|side|expand|open) )?(?:arrows?|chevron|caret|triangle|plus|button|icon|row|line|card|box|bar|section|menu|group|folder|page|list|drop ?down|tab|link|name|entry|record|item|person|profile|details|(?:(?:staff|team|crew) )?members?|staff|employees?|workers?|users?|contacts?|customers?|clients?|leads?|vendors?|subcontractors?|flechas?|flechita|boton|icono|fila|linea|tarjeta|cuadro|seccion|menu|grupo|lista|pagina|desplegable|pestana|enlace|nombre|registro|persona|perfil|detalles|miembro(?: del equipo)?|emplead[oa]s?|trabajador(?:es|a)?|usuari[oa]s?|contactos?|clientes?|prospectos?|proveedor(?:es)?|subcontratistas?)";
const NEXT =
  "(?:next to|beside|besides|by|near|right of|on the right of|to the right of|in front of|under|below|of|for|on|with|at|called|named|that says|which says|saying|where it says|al lado de|junto a|a la derecha de|cerca de|debajo de|de|del|para|que dice|donde dice|llamad[oa]|con)(?: (?:the|el|la|los|las))?";
const BEFORE = new RegExp(`^${THING} ${NEXT} (.+)$`);
const NAMED = new RegExp(`^${THING} (.+)$`);
const AFTER = new RegExp(`^(.+?) ${THING}$`);
const DOTS = new RegExp(`^(?:(?:three |3 |tres )?(?:dots|puntos|puntitos)|(?:more |mas )?(?:actions?|options|acciones|opciones)|menu)(?: (?:button|menu|boton))? ${NEXT} (.+)$`);

/** "Arrow next to Maria Lopez", "Maria Lopez's card" → "maria lopez". Null when it is only the name. */
export function without(spoken: string[]): string[] | null {
  const text = spoken.join(" ");
  const name = (BEFORE.exec(text) ?? AFTER.exec(text) ?? NAMED.exec(text))?.[1];
  return name ? name.split(" ") : null;
}

/** The arrow, the row or the menu next to a name. */
export function beside(spoken: string[]): Press[] {
  const of = DOTS.exec(spoken.join(" "))?.[1]?.split(" ");
  if (of) {
    const row = rows()
      .filter((r) => r.menu)
      .map((r) => ({ r, s: Math.max(matchName(of, words(r.name)), matchName(of, words(r.text))) }))
      .sort((a, b) => b.s - a.s)[0];
    return row && row.s > 0.62 ? [{ el: row.r.menu!, text: row.r.name || row.r.text.slice(0, 60) }] : [];
  }
  const name = without(spoken);
  return name ? findButtons(name, 0.62) : [];
}

/* ------------------------------------------------------------------ names, by ear */

/** From here on it is that one, when no other comes close. */
const SURE = 0.72;
const CLEAR = 0.12;
/** From here on it may be meant. */
const MAYBE = 0.6;
/** Never by the sound alone. */
const CAREFUL = /^(?:call|dial|ring|text|llamar|llama|marcar)\b/;

/** "Actions for Maria Lopez" is the menu of that row, and no name. */
const isMenu = (b: Press) => b.el.matches("[aria-haspopup=menu]") && inRow(b.el);

/** What sounds like that: `hit` when it is clear, else up to three to choose from. */
export function byEar(spoken: string[], among: Press[] = pressable(reach())): { hit?: Press; maybe: Press[] } {
  const bare = without(spoken);
  // "Medicine" is what browsers write for Madison.
  const said = [spoken, bare, ...[spoken, bare].map((x) => x && asNames(toWords(x.join(" "))).map((w) => w.n))].filter((x): x is string[] => x !== null);
  const seen = new Set<string>();
  const all = among
    .filter((b) => !guarded(b) && !isMenu(b) && !CAREFUL.test(plain(b.text)))
    .map((b) => ({ b, s: Math.max(...said.map((x) => soundsLike(x, words(nameOf(b))))) }))
    .filter((x) => x.s >= MAYBE)
    .sort((a, b) => b.s - a.s)
    .filter(({ b }) => {
      const name = plain(nameOf(b));
      return !seen.has(name) && Boolean(seen.add(name));
    });
  const [first, second] = all;
  if (first && first.s >= SURE && first.s - (second?.s ?? 0) >= CLEAR) return { hit: first.b, maybe: [] };
  return { maybe: all.slice(0, 3).map((x) => x.b) };
}

/* ------------------------------------------------------------------ people and records on the page */

const FOLDS = "summary,[aria-expanded]:not([aria-haspopup=menu])";
/** The cards and rows of the page: they fold out, or open a record. */
const entries = () =>
  pressable(page()).filter((b) => b.el.matches(`${FOLDS},tr`) || (b.el.closest("tbody,[data-row],ul,ol,article") !== null && !b.el.closest("nav,thead") && (b.title !== undefined || b.el.matches("a[href]"))));

/** The card or the row of that name. By the sound only when nothing else is called that. */
export function entry(name: string[], ear = true): Press | null {
  const all = entries();
  const exact = all.filter((b) => matchName(name, words(nameOf(b))) >= 0.93);
  if (exact.length) return exact[0]!;
  return ear ? (byEar(name, all).hit ?? null) : null;
}

/** "Scroll down to Maria", "to the notes": a card, a row, a button or a heading of the page. */
export function onPage(name: string[]): Press | null {
  const heads = [...page().querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,legend,label,th,dt,[data-slot=card-title]")]
    .filter(shown)
    .map((el): Press => ({ el, text: (el.innerText ?? "").replace(/\s+/g, " ").trim() }))
    .filter((b) => b.text && b.text.length < 80);
  const all = [...entries(), ...heads, ...pressable(page())];
  const tries = [name, without(name)].filter((x): x is string[] => x !== null).flatMap(ways);
  const best = all
    .map((b) => ({ b, s: Math.max(...tries.map((t) => Math.max(matchName(t, words(nameOf(b))), matchName(t, words(b.text))))) }))
    .reduce<{ b: Press; s: number } | null>((top, x) => (x.s >= 0.62 && x.s > (top?.s ?? 0) + 0.001 ? x : top), null);
  return best?.b ?? byEar(name, entries()).hit ?? byEar(name, heads).hit ?? null;
}

/* ------------------------------------------------------------------ dropdowns */

const LISTS = "select,[role=combobox]";
const OPENERS = `${LISTS},[aria-haspopup],[aria-expanded],summary`;
/** The menu with your own name on it. */
const MINE = /^(?:my )?(?:profile|account|user|name|perfil|cuenta|usuario|mi (?:perfil|cuenta|nombre))$/;
/** "My name", "the profile menu": the menu of whoever is signed in, when nothing else here has just that name. */
export const mine = (spoken: string[]) =>
  MINE.test(spoken.join(" ").replace(/ (?:menu|button|icon|picture|photo|boton|icono|foto)$/, "")) && reach() === document
    ? (openers(document).find((o) => !page().contains(o.el) && /\b(?:account|profile|cuenta|perfil)\b/.test(plain(o.text))) ?? null)
    : null;
const isOpen = (el: HTMLElement) => el.getAttribute("aria-expanded") === "true" || (el.tagName === "SUMMARY" && el.closest("details")?.open === true);

export type Opener = Press & { /** The choices come from this box. */ box?: Box; /** It is open already. */ open: boolean };
function openers(root: ParentNode): Opener[] {
  return [...root.querySelectorAll<HTMLElement>(OPENERS)]
    .filter((el) => shown(el) && !(el as HTMLButtonElement).disabled)
    .map((el): Opener => {
      const list = el.matches(LISTS);
      const press = list ? undefined : buttons(el.parentElement!).find((b) => b.el === el);
      const text = list ? labelOf(el).text || (el instanceof HTMLSelectElement ? "" : el.innerText.trim()) : (press?.text ?? "");
      return { el, text, ...(press?.title ? { title: press.title } : {}), open: isOpen(el), ...(list ? { box: { el, label: text, name: "", section: "", required: false } } : {}) };
    })
    .filter((o) => o.text);
}

function best(name: string[], all: Opener[]): Opener[] {
  const tries = ways(name);
  const scored = all.map((o) => ({ o, s: Math.max(...tries.flatMap((t) => [matchName(t, words(o.text)), matchName(t, words(nameOf(o)))])) }));
  const top = Math.max(0.6, ...scored.map((x) => x.s));
  // The same one in every row: they differ only in the name of the row.
  const same = scored.length > 0 && scored.every((x) => inRow(x.o.el)) ? 0.2 : 0.001;
  const hits = scored
    .filter((x) => x.s >= 0.6 && x.s >= top - same)
    .map((x) => x.o);
  if (hits.length) return hits.filter((o, i) => hits.findIndex((x) => plain(nameOf(x)) === plain(nameOf(o))) === i);
  const { hit } = byEar(name, all);
  return hit ? [hit as Opener] : [];
}

/**
 * "The status dropdown", "the Maria Lopez dropdown", "the account menu": whatever opens there and has that name. A list's
 * filters are often folded away: then they are opened first.
 */
export async function findOpener(name: string[]): Promise<Opener[]> {
  const covered = reach() !== document;
  const outside = (all: Opener[]) => all.filter((o) => !inRow(o.el));
  const look = () => {
    const near = best(name, outside(openers(base())));
    return near.length || covered ? near : best(name, outside(openers(document)));
  };
  const rowed = () => best(name, openers(base()).filter((o) => inRow(o.el)));
  const hits = look();
  if (hits.length || covered) return hits.length ? hits : rowed();
  const own = mine(name);
  if (own) return [own];
  const filters = buttons(page()).find((b) => b.el.getAttribute("aria-expanded") === "false" && /^(?:more )?(?:filters?|filtros?|mas filtros)$/.test(plain(nameOf(b))));
  if (!filters) return rowed();
  pressIt(filters.el);
  const found = (await until(() => (look().length ? look() : null), 700)) ?? [];
  if (!found.length && isOpen(filters.el)) pressIt(filters.el);
  return found.length ? found : rowed();
}
