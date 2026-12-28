"use client";

import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from "react";
import Link from "@/platform/link";
import { usePathname } from "@/platform/router";
import { ArrowUp, MessageCircleQuestionMark, Square, SquarePen, X } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { IconButton } from "@/components/ui";
import { askCrm } from "@/lib/ask-crm";
import { askHelpEvent, helpAnswerEvent } from "@/lib/workspace-events";
import { AnswerText } from "./answer-text";
import styles from "./help-chat.module.css";

type Message = { id: number; role: "user" | "assistant"; content: string; suggestions?: string[]; problem?: string };
type Start = { page: string; assistant: boolean; suggestions: string[] };
type AnswerEvent = { type: "text"; text: string } | { type: "done"; suggestions?: string[] } | { type: "error"; message: string };

const unreachable = "Help can't be reached right now. Try again in a minute.";
const problems: Record<number, string> = {
  401: "Your sign-in has ended. Refresh the page and sign in again.",
  403: "Help is for staff accounts.",
  423: "Help is locked in this CRM. Refresh the page.",
  429: "That's a lot of questions at once. Wait a minute, then ask again.",
};
/** Questions and answers sent along with a new question, so follow-ups make sense. */
const remembered = 8;

function readChat(key: string): Message[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    return Array.isArray(saved) ? (saved as Message[]).filter((message) => typeof message?.content === "string" && (message.role === "user" || message.role === "assistant")).map((message, id) => ({ ...message, id })) : [];
  } catch {
    return [];
  }
}

function writeChat(key: string, messages: Message[]) {
  try {
    sessionStorage.setItem(key, JSON.stringify(messages.slice(-40)));
  } catch { /* A full or blocked store only means the chat doesn't survive a refresh. */ }
}

/** The answered questions before this one, oldest first, then the question. */
function conversation(messages: Message[], question: string) {
  const turns: { role: "user" | "assistant"; content: string }[] = [];
  for (let index = 0; index + 1 < messages.length; index++) {
    const [asked, answer] = [messages[index], messages[index + 1]];
    if (asked.role === "user" && answer.role === "assistant" && answer.content.trim()) {
      turns.push({ role: "user", content: asked.content }, { role: "assistant", content: answer.content.slice(0, 6000) });
    }
  }
  return [...turns.slice(-2 * remembered), { role: "user" as const, content: question }];
}

/** The message button on every staff page, and its chat about how the CRM works. The chat lasts until the tab closes. */
export function HelpChat({ userId, isAdmin }: { userId: number; isAdmin: boolean }) {
  const t = useT();
  const path = usePathname();
  const storageKey = `help-chat:${userId}`;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [start, setStart] = useState<Start | null>(null);
  const [answering, setAnswering] = useState(false);
  const request = useRef<AbortController | null>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const empty = messages.length === 0;

  useEffect(() => {
    if (!open || start?.page === path) return;
    const loading = new AbortController();
    askCrm(`/help?page=${encodeURIComponent(path.slice(0, 300))}`, { signal: loading.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error())))
      .then(({ data }: { data: Omit<Start, "page"> }) => setStart({ page: path, ...data }))
      .catch(() => undefined); // The chat works without suggestions.
    return () => loading.abort();
  }, [open, path, start?.page]);

  useEffect(() => {
    // On a phone, focusing the box would open the keyboard over the suggestions.
    if (open) (window.matchMedia("(pointer: fine)").matches ? input.current : log.current)?.focus();
  }, [open]);

  useEffect(() => {
    // Keeps the newest question at the top, so a long answer is read from its start.
    const question = log.current?.querySelector<HTMLElement>("[data-latest]");
    if (open && question) log.current?.scrollTo({ top: question.offsetTop - 12 });
  }, [open, messages]);

  useEffect(() => () => request.current?.abort(), []);

  function show() {
    if (messages.length === 0) setMessages(readChat(storageKey));
    setOpen(true);
  }

  function close() {
    setOpen(false);
    requestAnimationFrame(() => launcher.current?.focus());
  }

  /** On a phone the chat fills the screen, so following a link closes it. */
  function leave() {
    if (window.matchMedia("(max-width: 640px)").matches) setOpen(false);
  }

  function reset() {
    request.current?.abort();
    request.current = null;
    setAnswering(false);
    setMessages([]);
    writeChat(storageKey, []);
    input.current?.focus();
  }

  async function ask(text: string, before = messages) {
    const question = text.trim();
    if (!question || answering) return;
    const controller = new AbortController();
    request.current = controller;
    const id = (before.at(-1)?.id ?? 0) + 1;
    let answer: Message = { id: id + 1, role: "assistant", content: "" };
    const render = () => {
      if (request.current !== controller) return; // A new chat was started meanwhile.
      const next = [...before, { id, role: "user" as const, content: question }, answer];
      setMessages(next);
      writeChat(storageKey, next);
    };
    setDraft("");
    setAnswering(true);
    render();
    try {
      const response = await askCrm("/help/ask", { signal: controller.signal, body: { messages: conversation(before, question), page: path } });
      if (!response.ok || !response.body) {
        const details = response.status === 422 ? await response.json().catch(() => null) as { message?: string } | null : null;
        answer = { ...answer, problem: t(details?.message ?? problems[response.status] ?? unreachable) };
      } else {
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let rest = "";
        let finished = false;
        while (true) {
          const { done, value } = await reader.read();
          rest += value ?? "";
          const lines = rest.split("\n");
          rest = lines.pop() ?? "";
          for (const line of lines) {
            if (!line) continue;
            const event = JSON.parse(line) as AnswerEvent;
            if (event.type === "text") answer = { ...answer, content: answer.content + event.text };
            else if (event.type === "done") { finished = true; answer = { ...answer, suggestions: event.suggestions }; }
            else if (event.type === "error") { finished = true; answer = { ...answer, problem: event.message }; }
          }
          if (done) break;
          render();
        }
        if (!finished) answer = { ...answer, problem: answer.content ? t("The answer was cut off. Please ask again.") : t(unreachable) };
      }
    } catch {
      answer = { ...answer, problem: controller.signal.aborted ? t("Stopped.") : answer.content ? t("The answer was cut off. Please ask again.") : t(unreachable) };
    }
    render();
    if (request.current === controller) {
      request.current = null;
      setAnswering(false);
    }
    return answer.problem ? "" : answer.content;
  }

  // A question from elsewhere, such as a voice command, which says the answer out loud.
  const askFromOutside = useEffectEvent(async (question: string) => {
    show();
    if (!question) return;
    const answer = await ask(question, messages.length ? messages : readChat(storageKey));
    window.dispatchEvent(new CustomEvent(helpAnswerEvent, { detail: answer ?? "" }));
  });
  useEffect(() => {
    const onAsk = (event: Event) => void askFromOutside(String((event as CustomEvent).detail));
    window.addEventListener(askHelpEvent, onAsk);
    return () => window.removeEventListener(askHelpEvent, onAsk);
  }, []);

  function onInputKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends with a keyboard; on a phone it starts a new line and the button sends.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || !window.matchMedia("(pointer: fine)").matches) return;
    event.preventDefault();
    void ask(draft);
  }

  const last = messages.at(-1);
  const latest = messages.findLast((message) => message.role === "user");
  const suggestions = empty ? start?.suggestions ?? [] : !answering && last?.role === "assistant" ? last.suggestions ?? [] : [];

  return <div className={styles.root}>
    {!open && <button ref={launcher} type="button" className={styles.launcher} onClick={show} aria-haspopup="dialog" aria-expanded={false} aria-label={t("Ask for help")}>
      <MessageCircleQuestionMark size={22} aria-hidden="true" /><span aria-hidden="true">{t("Help")}</span>
    </button>}
    {open && <section className={styles.panel} role="dialog" data-beside="" aria-label={t("Help chat")} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}>
      <header className={styles.header}>
        <span className={styles.mark} aria-hidden="true"><MessageCircleQuestionMark size={18} /></span>
        <h2>{t("Help")}</h2>
        {!empty && <IconButton type="button" onClick={reset} aria-label={t("Start a new chat")} title={t("New chat")}><SquarePen size={17} /></IconButton>}
        <IconButton type="button" onClick={close} aria-label={t("Close help")}><X size={18} /></IconButton>
      </header>
      <div className={styles.log} ref={log} role="log" aria-label={t("Questions and answers")} aria-busy={answering} tabIndex={0}>
        {empty && <div className={styles.welcome}>
          <strong>{t("How can I help?")}</strong>
          <p>{t("Ask how anything in the CRM works, where to find it, or how to do it.")}</p>
        </div>}
        {messages.map((message) => message.role === "user"
          ? <div key={message.id} className={styles.question} data-latest={message === latest || undefined}><span className="visually-hidden">{t("You:")} </span>{message.content}</div>
          : <div key={message.id} className={styles.answer}><span className="visually-hidden">{t("Help:")} </span>
            {message.content ? <AnswerText text={message.content} onLeave={leave} />
              : !message.problem && <span className={styles.typing}><span className="visually-hidden">{t("Looking that up…")}</span><i /><i /><i /></span>}
            {message.problem && <p className={styles.problem}>{message.problem}</p>}</div>)}
        {suggestions.length > 0 && <div className={styles.suggestions} role="group" aria-label={empty ? t("Common questions") : t("Related guides")}>
          <small>{empty ? t("Common questions") : t("Related")}</small>
          {suggestions.map((title) => <button key={title} type="button" onClick={() => void ask(title)}>{title}</button>)}
        </div>}
        {empty && isAdmin && start?.assistant === false && <p className={styles.setup}>{t("Answers come from the built-in guides. To let staff ask in their own words, connect the help assistant.")} <Link href="/admin/addons" onClick={leave}>{t("Open Add-ons")}</Link></p>}
      </div>
      <form className={styles.composer} onSubmit={(event) => { event.preventDefault(); void ask(draft); }}>
        <label className="visually-hidden" htmlFor="help-question">{t("Your question")}</label>
        <textarea id="help-question" name="question" ref={input} rows={1} maxLength={1000} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={onInputKey} placeholder={t("How do I…")} enterKeyHint="send" />
        {answering ? <button type="button" className={styles.send} onClick={() => request.current?.abort()} aria-label={t("Stop")}><Square size={14} fill="currentColor" aria-hidden="true" /></button>
          : <button type="submit" className={styles.send} disabled={!draft.trim()} aria-label={t("Send")}><ArrowUp size={18} aria-hidden="true" /></button>}
      </form>
      <p className={styles.note}>{t("Leave out passwords and customer details.")}{start?.assistant ? ` ${t("Answers can be wrong.")}` : ""}</p>
    </section>}
  </div>;
}
