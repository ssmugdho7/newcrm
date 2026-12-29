import { expect, test, type Page } from "@playwright/test";
import { accounts, demoPassword, hold, signIn, watchForCrashes } from "./helpers";

/**
 * A stand-in for the browser's speech recognition, microphone and speaking voice. `say` is what the recogniser of that
 * language hears. The microphone also hears the CRM's own answers, as it does on a real desk, and nothing while its track is off.
 */
async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    type Track = { enabled: boolean };
    type Fake = { lang: string; words: string; track?: Track; onresult?: (event: unknown) => void; onend?: () => void };
    const listening = new Set<Fake>();
    class Recognition {
      lang = "";
      words = "";
      track?: Track;
      onresult?: (event: unknown) => void;
      onend?: () => void;
      start(track?: Track) { this.words = ""; this.track = track; listening.add(this); }
      abort() { listening.delete(this); }
      stop() {
        listening.delete(this);
        setTimeout(() => { if (this.words) this.tell(true); this.onend?.(); }, 20);
      }
      tell(isFinal: boolean) {
        this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: this.words, confidence: isFinal ? 0.9 : 0 }], { isFinal })] });
      }
    }
    const into = (language: string, words: string) => {
      const ears = [...listening].filter((ear) => ear.lang.startsWith(language) && ear.track?.enabled !== false) as (Recognition & Fake)[];
      for (const ear of ears) { ear.words = `${ear.words} ${words}`.trim(); ear.tell(false); }
      return ears.length;
    };
    class Utterance { lang = ""; onstart?: () => void; onend?: () => void; onboundary?: (event: { name: string; charIndex: number }) => void; onerror?: (event: { error: string }) => void; constructor(public text: string) {} }
    const spoken: string[] = [];
    const interruptions: { during: string; language: string; words: string }[] = [];
    /** Answers that did not get to their end, and what was heard while it was speaking. */
    const cutOff: string[] = [], overheard: string[] = [];
    let now: Utterance | null = null, timers: number[] = [], silentSince = 0;
    /** Some browsers go on listening when their sound is off, and write the words down a moment later. */
    const mishears = (language: string, words: string) => {
      for (const ear of [...listening].filter((one) => one.lang.startsWith(language)) as (Recognition & Fake)[])
        setTimeout(() => { if (listening.has(ear)) { ear.words = `${ear.words} ${words}`.trim(); ear.tell(false); } }, 400);
    };
    const synthesis = {
      getVoices: () => ["en-US", "es-MX"].map((lang) => ({ name: lang, lang, localService: true, default: lang === "en-US" })),
      cancel() {
        const last = now;
        now = null;
        timers.forEach(clearTimeout);
        timers = [];
        if (last) cutOff.push(last.text);
        if (last) silentSince = performance.now();
        if (last) setTimeout(() => last.onerror?.({ error: "interrupted" }), 0);
      },
      speak(utterance: Utterance) {
        // A tap on the button starts the voice with a blank, as iPhones ask for.
        if (!utterance.text.trim()) return;
        now = utterance;
        spoken.push(`${utterance.lang.slice(0, 2)}: ${utterance.text}`);
        const words = [...utterance.text.matchAll(/\S+/g)];
        const over = interruptions.findIndex((one) => utterance.text.startsWith(one.during));
        let cut = over < 0 ? null : interruptions.splice(over, 1)[0]!;
        const at = (time: number, act: () => void) => timers.push(window.setTimeout(() => { if (now === utterance) act(); }, time));
        at(20, () => utterance.onstart?.());
        words.forEach((word, index) => at(40 + index * 40, () => {
          utterance.onboundary?.({ name: "word", charIndex: word.index });
          const own = word[0].toLowerCase().replace(/[.,?!()“”$]/g, "");
          if ((window as unknown as { leaky?: boolean }).leaky) mishears(utterance.lang.slice(0, 2), own);
          else if (into(utterance.lang.slice(0, 2), own)) overheard.push(word[0]);
          if (!cut || index < 2) return;
          if (into(cut.language, cut.words)) overheard.push(cut.words);
          cut = null;
        }));
        at(80 + words.length * 40, () => { now = null; silentSince = performance.now(); utterance.onend?.(); });
      },
    };
    Object.defineProperty(window, "speechSynthesis", { value: synthesis, configurable: true });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: Utterance, configurable: true });
    Object.assign(window, {
      SpeechRecognition: Recognition,
      webkitSpeechRecognition: Recognition,
      spoken,
      // Not while someone is in the middle of a sentence, or while the CRM is answering. Nobody's first word comes in sooner after that.
      hear: (language: string, words: string) => (now || performance.now() - silentSince < 600 || [...listening].some((ear) => ear.words) ? 0 : into(language, words)),
      interruptions,
      cutOff,
      overheard,
    });
    // No sound device is needed: the loudness meter reads silence.
    class Audio {
      state = "running";
      createAnalyser() { return { fftSize: 0, getFloatTimeDomainData: (data: Float32Array) => data.fill(0) }; }
      createMediaStreamSource() { return { connect() {} }; }
      async resume() {}
      async close() {}
    }
    Object.assign(window, { AudioContext: Audio });
    navigator.mediaDevices.getUserMedia = async () => {
      const track = (): object => ({ enabled: true, stop() {}, clone: track });
      const one = track();
      return { getTracks: () => [one], getAudioTracks: () => [one] } as unknown as MediaStream;
    };
  });
}

async function say(page: Page, language: "en" | "es", words: string) {
  // The next sentence is listened to as soon as the last one ended.
  await expect.poll(() => page.evaluate(([lang, text]) => (window as unknown as { hear: (lang: string, text: string) => number }).hear(lang, text), [language, words] as const)).toBeGreaterThan(0);
}

/** Somebody talks over the next answer that starts with these words, at its third word. */
async function talkOver(page: Page, during: string, words: string) {
  await page.evaluate(([start, text]) => { (window as unknown as { interruptions: object[] }).interruptions.push({ during: start, language: "en", words: text }); }, [during, words] as const);
}

/** What the CRM said out loud so far, with the language in front. */
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);

test("staff open pages, fill in a lead and save it by voice, in English and Spanish", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const bar = page.locator("section[data-voice]");
  await expect(bar.getByRole("status")).toContainText("Listening");

  await say(page, "en", "open the calendar");
  await expect(page).toHaveURL(/\/admin\/calendar$/);
  // The page opens before the sentence is over. Whoever goes on right away is not talked over with the answer.
  await expect.poll(() => spoken(page)).toEqual(["en: Opening Calendar"]);
  await say(page, "es", "muéstrame las facturas sin pagar");
  await expect(page).toHaveURL(/\/admin\/invoices\?state=unpaid$/);
  await expect(bar.getByRole("status")).toContainText("Mostrando Facturas");
  // Answered out loud, in the language that was spoken.
  await expect.poll(() => spoken(page)).toEqual(["en: Opening Calendar", "es: Mostrando Facturas"]);

  await say(page, "en", "new lead Vera Voice phone 305 555 0142 city Miami");
  await expect(page).toHaveURL(/\/admin\/leads\/new$/);
  await expect(page.locator('main input[name="name"]')).toHaveValue("Vera Voice");
  await expect(page.locator('main input[name="phone"]')).toHaveValue("305-555-0142");
  await expect(page.locator('main input[name="city"]')).toHaveValue("Miami");
  // The answer ends with the very words that come next.
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatch(/Say save it when it is right\.$/);
  await say(page, "en", "save it");
  await expect(page.getByText("Lead created successfully.")).toBeVisible();
  await say(page, "en", "open the first one");
  await expect(page.getByRole("heading", { name: "Vera Voice" })).toBeVisible();

  // Deleting is asked about first, and only the whole answer does it.
  await say(page, "en", "delete this lead");
  const question = page.locator("dialog.delete-dialog[open]");
  await expect(question).toBeVisible();
  await expect(bar.getByRole("status")).toContainText("yes, delete it");
  await say(page, "en", "no");
  await expect(question).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Vera Voice" })).toBeVisible();
  await say(page, "en", "delete this lead");
  await expect(question).toBeVisible();
  await expect(bar.getByRole("status")).toContainText("yes, delete it");
  await say(page, "en", "yes delete it");
  await expect(page).toHaveURL(/\/admin\/leads(\?|$)/);
  await page.goto("/admin/leads?q=Vera+Voice");
  await expect(page.getByRole("heading", { name: "Leads", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Vera Voice" })).toHaveCount(0);
  await page.getByRole("button", { name: "Speak a command" }).click();

  await say(page, "es", "apaga el micrófono");
  await expect(bar).toHaveCount(0);
  await crashes.assertHealthy();
});

test("dates are understood however they are said, in forms and above lists", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/tasks/new");
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  const start = page.locator('main input[name="starts_on"]'), due = page.locator('main input[name="due_on"]');

  // The cursor stands in the date, and only the date is said.
  await due.click();
  await say(page, "en", "10 12 2001");
  await expect(due).toHaveValue("2001-10-12");
  // The answer names the month, so that a wrong one is noticed.
  await expect(status).toContainText("October 12, 2001");
  await say(page, "en", "due date 12/25/2027");
  await expect(due).toHaveValue("2027-12-25");
  await say(page, "es", "fecha de inicio 12 de octubre de 2027");
  await expect(start).toHaveValue("2027-10-12");
  await expect(status).toContainText("12 de octubre de 2027");
  // In two breaths: the year comes later.
  await due.click();
  await say(page, "en", "october 15");
  await expect(due).toHaveValue(/-10-15$/);
  await expect(status).toContainText("October 15");
  await say(page, "en", "2028");
  await expect(due).toHaveValue("2028-10-15");
  // There is no thirteenth month: nothing is written, and it says how.
  await due.click();
  await say(page, "en", "13 13 2027");
  await expect(status).toContainText("October 12, 2001");
  await expect(due).toHaveValue("2028-10-15");

  // The period above a list has no form to save. Its button is pressed for them.
  await page.goto("/admin/accounting/journal");
  const from = page.locator('main input[name="from"]');
  await page.getByRole("button", { name: "Speak a command" }).click();
  await from.click();
  await say(page, "en", "10 12 2001");
  await expect(page).toHaveURL(/from=2001-10-12/);
  await say(page, "en", "from 10 1 2026 to 10 31 2026");
  await expect(page).toHaveURL(/from=2026-10-01&to=2026-10-31/);
  await expect(from).toHaveValue("2026-10-01");
  // The microphone stays on, and "undo" shows the list of before.
  await say(page, "en", "undo");
  await expect(page).toHaveURL(/from=2001-10-12/);
  await crashes.assertHealthy();
});

test("hesitations, changes of mind and half sentences are understood, and undone", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");

  await say(page, "en", "um open the invoices no wait the calendar");
  await expect(page).toHaveURL(/\/admin\/calendar$/);
  await say(page, "en", "open the");
  await expect(status).toContainText("Go on");
  await say(page, "en", "customers");
  await expect(page).toHaveURL(/\/admin\/customers$/);
  await say(page, "en", "undo that");
  await expect(page).toHaveURL(/\/admin\/calendar$/);
  await say(page, "es", "abre las facturas no perdón los clientes");
  await expect(page).toHaveURL(/\/admin\/customers$/);
  await say(page, "en", "the weather is so nice in Tampa today");
  await expect(status).toContainText("I heard");
  await expect(page).toHaveURL(/\/admin\/customers$/);
});

test("answers are spoken, can be cut short and turned off, and are not taken for commands", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const bar = page.locator("section[data-voice]");
  await expect(bar.getByRole("status")).toContainText("Listening");

  // "Opening Customers" is heard by the microphone too, and must not open anything again.
  await say(page, "en", "open customers");
  await expect(page).toHaveURL(/\/admin\/customers$/);
  await expect.poll(() => spoken(page)).toEqual(["en: Opening Customers"]);
  // A number is answered on the spot, with the records behind it on a card.
  await say(page, "es", "cuántas facturas vencidas hay");
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatch(/^es: .*factura.* vencida.* dólares/);
  await expect(page).toHaveURL(/\/admin\/customers$/);
  await expect(bar.getByRole("group", { name: "Facturas vencidas" }).getByRole("listitem").first()).toBeVisible();
  await say(page, "es", "ver todas");
  await expect(page).toHaveURL(/\/admin\/invoices\?state=overdue$/);

  // It has the word until it has finished: whoever talks over it is not heard, and neither is its own voice.
  await talkOver(page, "", "open the calendar");
  await say(page, "en", "what can I say");
  await expect.poll(async () => (await spoken(page)).at(-1)).toBe("en: Here are some things you can say.");
  await say(page, "en", "close");
  await expect(page).toHaveURL(/\/admin\/invoices\?state=overdue$/);
  expect(await page.evaluate(() => { const { cutOff, overheard } = window as unknown as Record<string, string[]>; return { cutOff, overheard }; })).toEqual({ cutOff: [], overheard: [] });
  // Pressing the ball cuts in, and it listens at once.
  await say(page, "en", "who owes me money");
  await page.waitForFunction(() => {
    const ball = document.querySelector<HTMLButtonElement>("section[data-voice] [data-ball]")!;
    if (!(window as unknown as { spoken: string[] }).spoken.at(-1)!.startsWith("en: Customers owe you") || ball.title !== "Stop speaking") return false;
    ball.click();
    return true;
  });
  expect(await page.evaluate(() => (window as unknown as { cutOff: string[] }).cutOff.length)).toBe(1);
  await say(page, "en", "open the calendar");
  await expect(page).toHaveURL(/\/admin\/calendar$/);

  await say(page, "en", "be quiet");
  await expect(bar.getByRole("button", { name: "Answers are only written. Turn the voice on" })).toBeVisible();
  const before = (await spoken(page)).length;
  await say(page, "en", "open the leads");
  await expect(page).toHaveURL(/\/admin\/leads$/);
  await expect(bar.getByRole("status")).toContainText("Opening Leads");
  expect(await spoken(page)).toHaveLength(before);
  // The choice stays on this computer.
  await page.reload();
  await page.getByRole("button", { name: "Speak a command" }).click();
  await bar.getByRole("button", { name: "Answers are only written. Turn the voice on" }).click();
  await say(page, "en", "open the calendar");
  await expect(page).toHaveURL(/\/admin\/calendar$/);
  await expect.poll(async () => (await spoken(page)).at(-1)).toBe("en: Opening Calendar");
});

test("questions about the business are answered with numbers, cards and follow-up questions", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const bar = page.locator("section[data-voice]");
  const status = bar.getByRole("status");
  await expect(status).toContainText("What can I do for you?");

  await say(page, "en", "how much came in this year");
  await expect(status).toContainText(/\$[\d,]+ came in this year/);
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatch(/^en: \$[\d,]+ came in this year/);
  await expect(bar.getByRole("button", { name: /^See all \(\d+\)$/ })).toBeVisible();
  await say(page, "en", "and last year");
  await expect(status).toContainText("last year");
  await say(page, "en", "who owes me money");
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatch(/^en: Customers owe you \$[\d,]+/);
  await say(page, "en", "the first one");
  await expect(page).toHaveURL(/\/admin\/customers\/\d+$/);

  // On a customer, a name on its own tabs is that tab. "All" of them is the whole list.
  await say(page, "en", "open the invoices");
  await expect(page).toHaveURL(/\/admin\/customers\/\d+\?tab=invoices$/);

  // It answers to the end. Right after that its own words are a command like any other.
  await say(page, "en", "who owes me money");
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatch(/^en: Customers owe you/);
  await say(page, "en", "open all the invoices");
  await expect(page).toHaveURL(/\/admin\/invoices$/);
  // Two fit: it reads both out, and then the name is enough.
  await say(page, "en", "open customer household");
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatch(/^en: 2 matches for household/);
  await say(page, "en", "Parker");
  await expect(page.getByRole("heading", { name: /^Parker Household/ })).toBeVisible();

  // About the voice itself: the answer before stays the one to repeat.
  await say(page, "en", "how is my day");
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatch(/^en: Good (morning|afternoon|evening)/);
  const day = (await spoken(page)).at(-1);
  await say(page, "en", "even faster");
  await expect(bar.getByRole("button", { name: "Speed, volume and voice" })).toHaveText("1.25×");
  await say(page, "en", "repeat that");
  await expect.poll(async () => (await spoken(page)).at(-1)).toBe(day);
  await say(page, "en", "how are you");
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatch(/^en: .*\?$/);

  // The ball pauses and goes on.
  await say(page, "en", "take a break");
  await expect(status).toContainText("Paused");
  await bar.getByRole("button", { name: "Go on listening" }).first().click();
  await expect(status).toContainText("Listening");
  await bar.getByRole("button", { name: "Pause" }).first().click();
  await expect(status).toContainText("Paused");
  await bar.getByRole("button", { name: "Go on listening" }).first().click();
  await say(page, "en", "goodbye");
  await expect(bar).toHaveCount(0);
  await crashes.assertHealthy();
});

test("a sentence about a page that is still on its way waits for it", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  const waiting = page.locator("[data-page-waiting]");

  const list = await hold(page, /\/api\/v1\/customers\?/);
  await say(page, "en", "open customers");
  await expect(waiting).toBeVisible();
  await say(page, "en", "click on the account manager dropdown");
  // Long enough to have been answered, if it had not waited.
  await page.waitForTimeout(2000);
  await expect(waiting).toBeVisible();
  await list.release();
  await expect(status).toContainText("Account manager: say one of these");
  await say(page, "en", "cancel");

  await say(page, "en", "who owes me money");
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatch(/^en: Customers owe you/);
  const record = await hold(page, /\/api\/v1\/customers\/\d+/);
  await say(page, "en", "the first one");
  await expect(waiting).toBeVisible();
  await say(page, "en", "open the invoices");
  await page.waitForTimeout(2000);
  await expect(page).toHaveURL(/\/admin\/customers\/\d+$/);
  await record.release();
  await expect(page).toHaveURL(/\/admin\/customers\/\d+\?tab=invoices$/);
});

test("an answer that takes long begins with a word that is not taken for a command", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");
  const line = await page.context().newCDPSession(page);
  await line.send("Network.enable");
  await line.send("Network.emulateNetworkConditions", { offline: false, latency: 1800, downloadThroughput: -1, uploadThroughput: -1 });
  // "One second" is heard by the microphone too: "one" is not the first choice of a list.
  for (const [language, words, answer] of [["en", "who owes me money", /^en: Customers owe you \$[\d,]+/], ["es", "cuánto entró este año", /^es: Entraron [\d,]+ dólares/], ["en", "how many leads came in this month", /^en: .*new leads? this month/]] as const) {
    const before = (await spoken(page)).length;
    await say(page, language, words);
    await expect.poll(async () => (await spoken(page)).length, { timeout: 10_000 }).toBe(before + 2);
    const [first, second] = (await spoken(page)).slice(before);
    expect(first).toMatch(language === "es" ? /^es: (Déjame ver|Un segundo|Voy a revisar)\./ : /^en: (Let me check|One second|Let me look)\./);
    expect(second).toMatch(answer);
    await expect(status).toContainText(words);
  }
});

test("its own \"Let me check\" is no command, also in a browser that hears it late", async ({ page }) => {
  await fakeSpeech(page);
  await page.addInitScript(() => Object.assign(window, { leaky: true }));
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");
  const line = await page.context().newCDPSession(page);
  await line.send("Network.enable");
  await line.send("Network.emulateNetworkConditions", { offline: false, latency: 1800, downloadThroughput: -1, uploadThroughput: -1 });
  for (const [words, answer] of [["who owes me money", /^en: Customers owe you \$[\d,]+/], ["how many leads came in this month", /^en: .*new leads? this month/]] as const) {
    const before = (await spoken(page)).length;
    await say(page, "en", words);
    await expect.poll(async () => (await spoken(page)).length, { timeout: 10_000 }).toBe(before + 2);
    // What it said comes in now, and nothing may follow from it.
    await page.waitForTimeout(2000);
    const said = (await spoken(page)).slice(before);
    expect(said).toHaveLength(2);
    expect(said[0]).toMatch(/^en: (Let me check|One second|Let me look)\./);
    expect(said[1]).toMatch(answer);
    await expect(status).toContainText(words);
  }
});

test("misheard questions, a lost first word and notes on their own page are understood", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");
  await say(page, "en", "who owns me money");
  await expect(status).toContainText(/Customers owe you \$[\d,]+/);
  await say(page, "en", "how menu leaves do we have");
  await expect(status).toContainText(/You have \d+ leads/);
  await say(page, "en", "who am I");
  await expect(status).toContainText(/You are signed in as \S+/);
  // Talk that only begins like a command.
  await say(page, "en", "customer called me yesterday");
  await expect(status).toContainText("customer called me yesterday");
  await expect(page).toHaveURL(/\/admin$/);

  // On the page of the notes, and once more with the first word lost.
  const title = page.locator('main input[name="title"]');
  for (const words of ["add a note call back on Monday", "a note call back on Monday"]) {
    await say(page, "en", "open the notes");
    await expect(page).toHaveURL(/\/admin\/notes$/);
    await say(page, "en", words);
    await expect(page).toHaveURL(/\/admin\/notes\/new/);
    await expect(title).toHaveValue("Call back on Monday");
    await title.fill("");
    await page.goto("/admin/notes");
    await page.getByRole("button", { name: "Speak a command" }).click();
    await expect(status).toContainText("Listening");
  }
});

test("the voice fits on a phone, stays small over a form and keeps its settings", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const bar = page.locator("section[data-voice]");
  await expect(bar).toHaveAttribute("data-look", "stage");
  const inside = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("section[data-voice] button, section[data-voice] [role=status]")].every((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= 375 && r.bottom <= 700; }) && document.documentElement.scrollWidth <= 375);
  expect(await inside()).toBe(true);
  await say(page, "en", "who owes me money");
  await expect(bar.getByRole("group", { name: "Who owes you" })).toBeVisible();
  expect(await inside()).toBe(true);

  await say(page, "en", "new lead Vera Phone");
  await expect(page).toHaveURL(/\/admin\/leads\/new$/);
  await expect(bar).toHaveAttribute("data-look", "bar");
  await expect(page.locator('main input[name="name"]')).toHaveValue("Vera Phone");
  expect(await inside()).toBe(true);
  await bar.getByRole("button", { name: "Speed, volume and voice" }).click();
  await bar.getByRole("button", { name: "1.5×" }).click();
  await bar.getByRole("button", { name: "Español" }).click();
  expect(await inside()).toBe(true);
  await page.reload();
  await page.getByRole("button", { name: "Speak a command" }).click();
  await expect(bar.getByRole("status")).toContainText("Te escucho");
  await bar.getByRole("button", { name: "Velocidad, volumen y voz" }).click();
  await expect(bar.getByRole("button", { name: "1.5×", exact: true }).last()).toHaveAttribute("aria-pressed", "true");
  await expect(bar.getByRole("button", { name: "Español" })).toHaveAttribute("aria-pressed", "true");
});

test("records are made, changed and followed up by voice from the customer on the screen", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/customers/1");
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");

  await say(page, "en", "what is their email");
  await expect(status).toContainText(/\S+@\S+/);

  await say(page, "en", "new invoice for this customer title voice roof item 1 shingles quantity 2 price 100 item 2 nails price 30");
  await expect(page).toHaveURL(/\/admin\/sales\/new\?kind=invoice&customer=1$/);
  await expect(page.locator('main input[name="title"]')).toHaveValue("Voice roof");
  await expect(page.locator('main input[name="description"]')).toHaveCount(2);
  await expect(page.locator('main input[name="price"]').nth(1)).toHaveValue("30");
  await say(page, "en", "the price of item 2 is 45");
  await expect(page.locator('main input[name="price"]').nth(1)).toHaveValue("45");
  await expect(page.locator('main input[name="price"]').first()).toHaveValue("100");
  await say(page, "en", "change the price of item 2 to 50");
  await expect(page.locator('main input[name="price"]').nth(1)).toHaveValue("50");
  await say(page, "en", "change item 2's price to 45");
  await expect(page.locator('main input[name="price"]').nth(1)).toHaveValue("45");
  await say(page, "en", "save it");
  await expect(page).toHaveURL(/\/admin\/sales\/\d+/);
  await expect(page.getByRole("heading", { name: /Voice roof/ }).first()).toBeVisible();

  await page.goto("/admin/customers/1");
  await page.getByRole("button", { name: "Speak a command" }).click();
  await say(page, "es", "agrega un recordatorio llamar por la voz mañana a las 10");
  await expect(page.locator('main input[name="note"]')).toHaveValue("Llamar por la voz");
  await expect(page.locator('main input[name="remind_at"]')).toHaveValue(/T10:00$/);
  await say(page, "es", "guárdalo");
  await expect(status).toContainText("Guardado");
  await expect(page.locator(".reminder-note", { hasText: "Llamar por la voz" }).first()).toBeVisible();
});

test("lists are put in order, a form is left empty and signing out stays with the person", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");

  await say(page, "en", "unpaid invoices oldest first");
  await expect(page).toHaveURL(/\/admin\/invoices\?(?=.*state=unpaid)(?=.*sort=issue_date)(?=.*dir=asc)/);
  await expect(page.locator("main thead th[aria-sort=ascending]")).toContainText("Date");

  // The name of another list is no filter of the one on the screen.
  await say(page, "en", "open the purchase orders");
  await expect(page).toHaveURL(/\/admin\/purchase-orders$/);
  await say(page, "en", "show me the draft invoices");
  await expect(page).toHaveURL(/\/admin\/invoices\?state=draft$/);
  await say(page, "en", "open the lead statuses");
  await expect(page).toHaveURL(/\/admin\/lead-settings$/);

  // The form for a new item unfolds on the list itself and has no button to leave it.
  await say(page, "en", "new product metal panel price 42");
  await expect(page).toHaveURL(/\/admin\/sales\/items$/);
  const item = page.locator("main details[open] form");
  await expect(item.locator('input[name="rate"]')).toHaveValue("42");
  await say(page, "en", "cancel");
  await expect(status).toContainText("not saved");
  await say(page, "en", "yes");
  await expect(item).toHaveCount(0);
  await expect(page.locator('main details form input[name="rate"]').first()).toHaveValue("");

  await say(page, "en", "log me out");
  await expect(status).toContainText("Sign out");
  await expect(page).toHaveURL(/\/admin\/sales\/items$/);
});

test("the voice knows how to reach somebody, and opens and closes what it is told", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const bar = page.locator("section[data-voice]");
  const status = bar.getByRole("status");
  await expect(status).toContainText("What can I do for you?");

  // Said digit by digit, written as usual.
  await say(page, "en", "what is Bright Line Electric's phone number");
  await expect.poll(async () => (await spoken(page)).at(-1)).toBe("en: Bright Line Electric’s phone number is 8 1 3, 5 5 5, 0 1 4 2.");
  await expect(status).toContainText("Bright Line Electric’s phone number is (813) 555-0142.");
  await expect(bar.getByRole("group", { name: "Bright Line Electric" })).toContainText("(813) 555-0142");
  await say(page, "es", "cuál es el correo de Morgan");
  await expect(status).toContainText(/Morgan Household .*customer@smartchoice\.test/);
  await say(page, "en", "open the record");
  await expect(page.getByRole("heading", { name: /^Morgan Household/ })).toBeVisible();

  const chat = page.getByRole("dialog", { name: "Help chat" });
  await say(page, "en", "open the help chat");
  await expect(chat).toBeVisible();
  await say(page, "en", "close the chat");
  await expect(chat).toBeHidden();
  await expect(page.getByRole("heading", { name: /^Morgan Household/ })).toBeVisible();

  await say(page, "en", "new task call it order shingles");
  await expect(page.locator('main input[name="name"]')).toHaveValue("Order shingles");
  await say(page, "en", "call it order more shingles");
  await expect(page.locator('main input[name="name"]')).toHaveValue("Order more shingles");
  // Nothing is lost without asking, also when only the beginning of a sentence was heard so far.
  await say(page, "en", "close the task");
  await expect(status).toContainText("is not saved");
  await say(page, "en", "yes");
  await expect(page.locator('main input[name="name"]')).toHaveCount(0);
  await crashes.assertHealthy();
});

test("with a Claude key only unclear sentences are sent, and the answer is carried out", async ({ page }) => {
  const asked: { said: string[] }[] = [];
  await page.route("**/api/v1/voice", (route) => route.fulfill({ json: { data: { ai: true } } }));
  await page.route("**/api/v1/voice/think", async (route) => {
    asked.push(route.request().postDataJSON());
    const step = { do: "create", target: "Lead", query: "", filter: "", number: 0, fields: [{ box: "name", value: "Bob Ladder" }, { box: "city", value: "Tampa" }] };
    return route.fulfill({ json: { data: { steps: [step], reply: "", lang: "en" } } });
  });
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const ready = page.waitForResponse("**/api/v1/voice");
  await page.getByRole("button", { name: "Speak a command" }).click();
  await ready;
  await expect(page.locator("section[data-voice]").getByRole("status")).toContainText("Listening");

  await say(page, "en", "open the calendar");
  await expect(page).toHaveURL(/\/admin\/calendar$/);
  expect(asked).toHaveLength(0);
  await say(page, "en", "somebody from Tampa called Bob Ladder wants a roof");
  await expect(page).toHaveURL(/\/admin\/leads\/new$/);
  await expect(page.locator('main input[name="name"]')).toHaveValue("Bob Ladder");
  await expect(page.locator('main input[name="city"]')).toHaveValue("Tampa");
  expect(asked).toHaveLength(1);
  expect(asked[0].said[0]).toContain("Bob Ladder");
});

test("things on other pages are made, renamed, corrected and deleted by voice", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");

  // The last line of a list with a form on every line, and no line that is there already.
  await say(page, "en", "new expense category crane rental");
  await expect(page).toHaveURL(/\/admin\/expense-categories$/);
  const names = page.locator('.option-list input[name="name"]');
  await expect(names.last()).toHaveValue("Crane rental");
  await say(page, "en", "save it");
  await expect(status).toContainText("Saved");
  await expect(names.last()).toHaveValue("");
  await say(page, "en", "rename crane rental to lift rental");
  await expect(status).toContainText("Lift rental");
  await say(page, "en", "save it");
  await expect(status).toContainText("Saved");
  await page.reload();
  await expect.poll(() => names.evaluateAll((list) => list.map((x) => (x as HTMLInputElement).value))).toContain("Lift rental");
  await page.getByRole("button", { name: "Speak a command" }).click();
  await expect(status).toContainText("Listening");
  await say(page, "en", "delete lift rental");
  await expect(page.locator("dialog.delete-dialog[open]")).toBeVisible();
  await say(page, "en", "yes delete it");
  await expect(page.locator("dialog.delete-dialog[open]")).toHaveCount(0);
  await expect.poll(() => names.evaluateAll((list) => list.map((x) => (x as HTMLInputElement).value))).not.toContain("Lift rental");

  // What is written can be corrected without the keyboard.
  await say(page, "en", "new vendor Harbor Tools");
  await expect(page).toHaveURL(/\/admin\/vendors\/new$/);
  await say(page, "en", "notes bring the long ladder");
  const notes = page.locator('main textarea[name="notes"]');
  await expect(notes).toHaveValue("Bring the long ladder");
  await say(page, "en", "delete the last word");
  await expect(notes).toHaveValue("Bring the long");
  await say(page, "en", "replace long with short");
  await expect(notes).toHaveValue("Bring the short");
  await say(page, "en", "clear the notes");
  await expect(notes).toHaveValue("");
});

test("one box of a record or a setting is changed by name, and saved only after yes", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");

  await say(page, "en", "change the invoice prefix to BILL");
  await expect(page).toHaveURL(/\/admin\/sales\/settings/);
  const prefix = page.locator('input[name="invoice_prefix"]');
  await expect(prefix).toHaveValue(/^BILL/i);
  await expect(status).toContainText("Shall I save it?");
  await say(page, "en", "no");
  await expect(status).toContainText("nothing was changed");
  await page.reload();
  await expect(prefix).not.toHaveValue(/^BILL/i);

  await page.getByRole("button", { name: "Speak a command" }).click();
  await expect(status).toContainText("Listening");
  await say(page, "en", "change our phone number to 305 555 0142");
  await expect(status).toContainText("Shall I save it?");
  await say(page, "en", "yes");
  await expect(status).toContainText("Saved");
  await page.reload();
  await expect(page.locator('main input[name="phone"]')).toHaveValue(/0142/);
});

test("without a microphone a command can be typed, and restricted pages stay closed", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("No", "NotAllowedError"); };
  });
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  await page.keyboard.press("Alt+KeyV");
  const bar = page.locator("section[data-voice]");
  await expect(bar.getByRole("status")).toContainText("microphone is blocked");
  const command = bar.getByLabel("Type a command instead");
  await command.fill("open my reminders");
  await command.press("Enter");
  await expect(page).toHaveURL(/\/admin\/reminders$/);
  await command.fill("open appearance");
  await command.press("Enter");
  await expect(bar.getByRole("status")).toContainText("Your account can't open");
  await expect(page).toHaveURL(/\/admin\/reminders$/);
});

test("staff only hear the numbers their account may see", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");
  await say(page, "en", "how much came in this month");
  await expect(status).toContainText("Your account can't see this");
  await say(page, "en", "how is my day");
  await expect(status).toContainText(/appointment/);
  await expect(status).not.toContainText("$");
});

test("the browser lets staff use the microphone, whichever page they came from", async ({ page }) => {
  // A browser keeps the rules of the first page it loaded, and the customer pages do not allow the microphone.
  const allowed = () => page.evaluate(() => (document as unknown as { featurePolicy: { allowsFeature: (name: string) => boolean } }).featurePolicy.allowsFeature("microphone"));
  const signInHere = async () => {
    await page.locator('input[name="email"]').fill(accounts.staff);
    await page.locator('input[name="password"]').fill(demoPassword);
    await page.locator('form button[type="submit"]').click();
  };
  await page.goto("/sign-in");
  expect(await allowed()).toBe(false);
  await page.getByRole("link", { name: /Staff sign-in/ }).click();
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await expect.poll(() => allowed().catch(() => false)).toBe(true);
  await signInHere();
  await expect(page).toHaveURL(/\/admin$/);
  expect(await allowed()).toBe(true);

  // Straight into the workspace from a customer page, without a full page load.
  await page.goto("/register");
  expect(await allowed()).toBe(false);
  // The page loads itself once more, so an answer can be cut off by that load; the next one counts.
  await page.evaluate(() => {
    const form = document.body.appendChild(document.createElement("form"));
    form.action = "/admin/reminders";
    form.requestSubmit();
  });
  await expect(page).toHaveURL(/\/admin\/reminders\??$/);
  await expect.poll(() => allowed().catch(() => false)).toBe(true);
  await expect(page.getByRole("button", { name: "Speak a command" })).toBeVisible();
});

test("customers have no voice commands", async ({ page }) => {
  await signIn(page, "customer", accounts.customer);
  await expect(page).toHaveURL(/\/portal/);
  await expect(page.getByRole("button", { name: "Speak a command" })).toHaveCount(0);
});

test("people, cards and dropdowns are found by the name on the screen, also when it is heard wrong", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/staff");
  await page.getByRole("button", { name: "Speak a command" }).click();
  const bar = page.locator("section[data-voice]");
  const status = bar.getByRole("status");
  await expect(status).toContainText("Listening");
  const cards = page.locator("details.staff-card");
  // Two names of the people who are there, whoever the demo data has.
  const names = (await cards.locator("strong").allInnerTexts()).map((name) => name.replace(/\s*\(.*$/, "").trim());
  const [one, two] = names.filter((name) => name.split(" ").length > 1 && names.filter((other) => other === name).length === 1) as [string, string];
  const card = (name: string) => cards.filter({ has: page.locator("strong", { hasText: name }) });

  await say(page, "en", `click on ${one.toLowerCase()}`);
  await expect(card(one)).toHaveAttribute("open");
  // Only the name is said, not everything on the card.
  await expect.poll(async () => (await spoken(page)).at(-1) ?? "").not.toContain("@");
  await say(page, "en", `click on the ${two.toLowerCase()} dropdown`);
  await expect(card(two)).toHaveAttribute("open");
  await page.reload();
  await page.getByRole("button", { name: "Speak a command" }).click();
  await expect(status).toContainText("Listening");
  // Nobody here has a number: the card is what there is.
  await say(page, "en", `call ${two.toLowerCase().replace(" ", "")}`);
  await expect(status).toContainText(`no phone number for ${two}`);
  await expect(card(two)).toHaveAttribute("open");

  // A filter that is folded away: opened, chosen and applied.
  await say(page, "en", "open customers");
  await expect(page).toHaveURL(/\/admin\/customers$/);
  await say(page, "en", "click on the account manager dropdown");
  await expect(status).toContainText("Account manager: say one of these");
  await say(page, "en", "the first one");
  await expect(page).toHaveURL(/manager=\d+/);
});

test("a click on somebody's first name opens that card, from any page, also with \"uhmm\" and when it is heard wrong", async ({ page }) => {
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");
  const cards = page.locator("details.staff-card");
  const card = (name: string) => cards.filter({ has: page.locator("strong", { hasText: name }) });

  // Said on the first page: the team is somewhere else.
  await say(page, "en", "uhmm click on Jordan");
  await expect(page).toHaveURL(/\/admin\/staff$/);
  await expect(card("Jordan Ellis")).toHaveAttribute("open");
  await expect(card("Jordan Ellis").locator("summary")).toBeInViewport();
  await say(page, "en", "close Jordan");
  await expect(card("Jordan Ellis")).not.toHaveAttribute("open");
  // Only the name, and the name as a browser may write it.
  await say(page, "en", "Jordan");
  await expect(card("Jordan Ellis")).toHaveAttribute("open");
  await say(page, "en", "close it");
  await expect(card("Jordan Ellis")).not.toHaveAttribute("open");
  await say(page, "en", "can you click on the staff member Jorden");
  await expect(card("Jordan Ellis")).toHaveAttribute("open");
  await say(page, "es", "cierra Jordan");
  await expect(card("Jordan Ellis")).not.toHaveAttribute("open");
  await say(page, "es", "haz clic en Jordan");
  await expect(card("Jordan Ellis")).toHaveAttribute("open");
  await page.reload();
  await page.getByRole("button", { name: "Speak a command" }).click();
  await expect(status).toContainText("Listening");
  await say(page, "en", "click on the first staff member");
  await expect(cards.first()).toHaveAttribute("open");
});

test("the page scrolls however it is said, and as far as it is said", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 500 });
  await fakeSpeech(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "Speak a command" }).click();
  const status = page.locator("section[data-voice]").getByRole("status");
  await expect(status).toContainText("Listening");
  const at = () => page.evaluate(() => Math.round(window.scrollY));
  const room = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(room).toBeGreaterThan(600);

  await say(page, "en", "uhmm scroll down a little bit");
  await expect.poll(at).toBe(150);
  await say(page, "en", "a little more");
  await expect.poll(at).toBe(300);
  await say(page, "en", "school down");
  await expect.poll(at).toBe(Math.min(675, room));
  await say(page, "es", "eh sube un poquito");
  await expect.poll(at).toBe(Math.min(675, room) - 150);
  await say(page, "en", "scroll all the way to the end");
  await expect.poll(at).toBe(room);
  await say(page, "en", "scroll down some more");
  await expect(status).toContainText("That is the end of the page");
  await say(page, "en", "go back up to the top");
  await expect.poll(at).toBe(0);
});
