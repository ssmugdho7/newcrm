/** Voice commands, part 9: write several spoken values in the open form, and say what happened. */
import { isFirm, places, type Part } from "./fields";
import { boxes, buttons, fill, findBox, inForm, isDate, keep, lastSpot, missing, nameOfBox, shown, shows, until, wait, wroteIn, type Box } from "./hands";
import type { Outcome, T } from "./act";
import { say, tellDate, toWords, words, type Word } from "./words";

export type Filled = {
  done: Array<{ name: string; value: string }>;
  missed: Array<{ name: string; value: string; list: boolean; none?: boolean; /** It takes a date. */ day?: boolean }>;
  before: Array<() => void>;
  /** Everything went into lists that save by themselves. */ instant?: boolean;
};

const section = (b: Box) => words(b.section).join(" ");
/** A line of an invoice: "item 2". */
const ITEM = /^(item|line|articulo|linea|renglon) (\d+)$/;
const isRadio = (b: Box) => (b.el as HTMLInputElement).type === "radio";

/** `patient`: the form is still opening. */
export async function fillAll(spoken: Part[], patient = false): Promise<Filled> {
  const out: Filled = { done: [], missed: [], before: [] };
  const put = async (box: Box, part: Part, value: Word[] = part.value) => {
    const old = keep(box);
    if (old) out.before.push(old);
    const written = await fill(box, value, part.exact, part.more);
    if (written === null)
      return void out.missed.push({
        name: nameOfBox(box) || part.label.join(" "),
        value: say(value),
        list: /combobox/.test(box.el.getAttribute("role") ?? "") || box.el instanceof HTMLSelectElement,
        day: isDate(box),
      });
    wroteIn(box);
    const own = box.el.closest(".status-form");
    if (own) {
      await wait(60);
      await until(() => !(box.el as HTMLSelectElement).disabled, 8000);
      const wrong = own.querySelector<HTMLElement>(".field-error")?.innerText.trim();
      if (wrong) return void out.missed.push({ name: nameOfBox(box), value: say(value), list: false });
    }
    out.instant = own !== null && out.instant !== false;
    // "First name John, last name Smith" in one box: said once.
    const label = nameOfBox(box);
    out.done = [...out.done.filter((d) => d.name !== label), { name: label, value: written }];
  };
  /** The box for a company shows only after choosing "company". */
  const asCompany = async (list: Box[]): Promise<Box | null> => {
    const real = list.find((b) => b.kind === "company" && !isRadio(b));
    if (real) return real;
    const choice =
      list.find((b) => b.kind === "company" && isRadio(b))?.el ??
      buttons().find((b) => /^(company|empresa|compania|business|negocio)$/i.test(words(b.text).join(" ")) && /tab|radio/.test(b.el.getAttribute("role") ?? ""))?.el;
    if (!choice) return null;
    choice.click();
    return until(() => boxes().find((b) => b.kind === "company" && !isRadio(b)), 1200);
  };

  const parts = [...spoken];
  while (parts.length) {
    const part = parts.shift()!;
    // A customer who was chosen already: the cross next to the name brings the search box back.
    if (part.kind === "customer" && !boxes().some((b) => b.kind === "customer")) {
      const other = [...document.querySelectorAll<HTMLElement>(".party-chosen button")].find(shown);
      const old = other?.closest(".party-chosen")?.querySelector("strong")?.textContent?.trim();
      other?.click();
      const box = other ? await until(() => boxes().find((b) => b.kind === "customer"), 800) : null;
      if (box) {
        await put(box, part);
        // Nobody by that name: the one who stood there stays.
        if (old && out.missed.at(-1)?.name === nameOfBox(box) && box.el.isConnected) await fill(box, toWords(old), old);
        continue;
      }
    }
    // "Item 2…" while there is only one: a line more.
    const item = ITEM.exec(part.in?.join(" ") ?? "");
    const same = item && boxes().find((b) => ITEM.exec(section(b))?.[2] === item[2]);
    if (same) part.in = words(same.section);
    if (item && !same) {
      const count = Math.max(0, ...boxes().map((b) => Number(ITEM.exec(section(b))?.[2] ?? 0)));
      const add =
        Number(item[2]) === count + 1
          ? buttons().findLast((b) => /^(add|agregar|anadir) (another |a |otra |otro |una |un )?(line|item|linea|articulo|renglon)\b/.test(words(b.text).join(" ")))
          : undefined;
      add?.el.click();
      if (!add || !(await until(() => boxes().some((b) => ITEM.exec(section(b))?.[2] === item[2]), 1500))) {
        out.missed.push({ name: item[0], value: say(part.value), list: false });
        continue;
      }
      part.in = words(boxes().find((b) => ITEM.exec(section(b))?.[2] === item[2])!.section);
      const off = new RegExp(`^(remove|delete|quitar|eliminar) .*\\b${item[2]}$`);
      out.before.push(() =>
        buttons()
          .find((b) => off.test(words(b.text).join(" ")))
          ?.el.click(),
      );
    }
    const list = boxes();
    if (part.kind === "name" && !part.in && !part.half) {
      // Some forms ask "person or company" first, and keep first and last name apart.
      const company = isFirm(part.value.map((w) => w.n)) && !list.some((b) => b.kind === "name") ? await asCompany(list) : null;
      if (company) {
        await put(company, part);
        continue;
      }
      const first = list.find((b) => b.kind === "first");
      const last = list.find((b) => b.kind === "last");
      if (first && last && !list.some((b) => b.kind === "name")) {
        const cut = part.value.length > 2 ? Math.ceil(part.value.length / 2) : 1;
        await put(first, part, part.value.slice(0, cut));
        if (part.value.length > 1) await put(last, part, part.value.slice(cut));
        continue;
      }
    }
    if (part.kind === "company" && !list.some((b) => b.kind === "company" && !isRadio(b))) {
      const box = await asCompany(list);
      if (box) {
        await put(box, part);
        continue;
      }
    }
    // "First name", "last name", where the form has one box for both.
    const half = part.half ?? (part.kind === "first" || part.kind === "last" ? part.kind : null);
    const whole = half && !part.exact && !list.some((b) => b.kind === half) ? findBox({ ...part, label: ["name"], kind: "name" }, list) : null;
    if (whole?.kind === "name") {
      const old = toWords(shows(whole));
      await put(whole, part, half === "first" ? [...part.value, ...old.slice(1)] : [...old.slice(0, old.length > 1 ? -1 : 1), ...part.value]);
      continue;
    }
    // A list that takes its first day in shows its boxes again a moment later.
    const slow = !out.done.length ? (patient && !out.missed.length ? 3000 : 0) : inForm() ? 0 : 1500;
    const box = findBox(part, list) ?? (slow ? await until(() => findBox(part, boxes()), slow) : null);
    if (!box) {
      // A note where the only place to write has another name.
      const free = (b: Box) =>
        !shows(b) && (b.el instanceof HTMLTextAreaElement || b.el.isContentEditable || (b.el instanceof HTMLInputElement && b.el.type === "text" && b.el.getAttribute("role") !== "combobox"));
      const only =
        part.kind === "notes"
          ? list.find((b) => b.el instanceof HTMLTextAreaElement || b.el.isContentEditable)
          : // "New product metal panel": what it is goes in the first box that has to be filled in.
            part.kind === "name" && patient
            ? (list.find((b) => b.required && free(b)) ?? list.find((b) => b.kind === "description" && free(b)))
            : undefined;
      if (only) await put(only, part);
      else out.missed.push({ name: part.label.join(" "), value: say(part.value), list: false, none: true });
      continue;
    }
    // "123 Main Street Miami Florida 33101": each piece in its own box.
    const beside = (kind: string) => list.find((b) => b.kind === kind && section(b) === section(box) && b !== box);
    if (["address", "city", "state"].includes(box.kind ?? "") && !part.exact && part.value.length > 1 && beside("zip") && (box.kind === "city" || beside("city"))) {
      const { rest, found } = places(part.value, box.kind === "address");
      const more = (["city", "state", "zip", "country"] as const).flatMap((kind): Part[] => {
        const to = found[kind] && beside(kind);
        return to && !parts.some((p) => p.kind === kind) ? [{ label: words(to.label), kind, value: found[kind]!, ...(to.section ? { in: words(to.section) } : {}) }] : [];
      });
      await put(box, part, rest);
      parts.unshift(...more);
      continue;
    }
    await put(box, part);
    await wait(30);
  }
  return out;
}

const short = (text: string) => (text.length > 44 ? `${text.slice(0, 42)}…` : text);
/** `asks`: a record that exists was changed, and it only counts after "yes". */
export function filled({ done, missed, before, instant }: Filled, tell: T, more?: () => Promise<boolean>, asks = false): Outcome {
  const not = missed
    .map((m) =>
      m.none
        ? tell("noBox", { name: m.name })
        : m.list
          ? tell("notInList", { name: m.name, value: m.value })
          : m.value
            ? `${tell("notFilled", { name: m.name, value: short(m.value) })}${m.day ? ` ${tell("sayDate")}` : ""}`
            : tell("noBox", { name: m.name }),
    )
    .join(" ");
  if (!done.length) return { line: not, tone: "miss" };
  const need = missing();
  // The period of a report has nothing to save.
  const next = instant || !inForm() ? "" : need.length ? tell("stillNeeded", { name: need.slice(0, 3).join(", ") }) : tell(asks ? "askSave" : "saySave");
  return {
    line: [
      done
        .map((d, i) => {
          // "Item 1 · Unit price", and after it only "Quantity".
          const part = d.name.includes(" · ") ? d.name.slice(0, d.name.indexOf(" · ") + 3) : "";
          const name = part && done[i - 1]?.name.startsWith(part) ? d.name.slice(part.length) : d.name;
          return /^[✓✗]$/.test(d.value) ? `${name} ${d.value}` : `${name}: ${short(tellDate(d.value, tell("place")))}`;
        })
        .join(" · ") + ".",
      not,
      next,
    ]
      .filter(Boolean)
      .join(" "),
    tone: missed.length ? "care" : "ok",
    save: !instant && inForm() && !need.length,
    asks: asks && !instant,
    undo: async () => {
      for (const put of before.toReversed()) put();
      return ((await more?.()) ?? false) || before.length > 0;
    },
    box: lastSpot(),
  };
}
