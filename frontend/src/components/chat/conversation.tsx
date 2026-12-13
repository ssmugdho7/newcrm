"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { Download, Paperclip, Pencil, SendHorizontal, Settings, SmilePlus, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { useUploadTypes } from "@/components/upload-types-context";
import { editMessage, markRead, reactToMessage, removeMessage, sendMessage } from "@/lib/chat-actions";
import { chatChangedEvent, chatDay, chatDayLabel, chatFileLimit, chatReactions, linkParts, type ChatFeed, type ChatMessage, type ChatMessageState } from "@/lib/chat";
import { fileSize } from "@/lib/support";
import { clock } from "@/lib/work";

const merge = (current: ChatMessage[], next: ChatMessage[]) =>
  [...new Map([...current, ...next].map((message) => [message.id, message])).values()].sort((a, b) => a.id - b.id);
const changed = () => window.dispatchEvent(new Event(chatChangedEvent));

function Body({ text }: { text: string }) {
  return <p>{linkParts(text).map((part, index) => part.href
    ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a> : part.text)}</p>;
}

function Message({ message, showAuthor, onUpdate, onError }: { message: ChatMessage; showAuthor: boolean; onUpdate: (message: ChatMessage) => void; onError: (text: string) => void }) {
  const [tools, setTools] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const apply = async (work: Promise<ChatMessageState>) => {
    setBusy(true);
    const state = await work.catch((): ChatMessageState => ({ message: "That didn't go through. Try again." }));
    setBusy(false);
    if (state.sent) onUpdate(state.sent);
    else onError(state.message ?? "That didn't go through. Try again.");
    return Boolean(state.sent);
  };
  const react = async (emoji: string) => { if (await apply(reactToMessage(message.id, emoji))) setTools(false); };
  if (message.removed) return <li className="chat-message removed" data-mine={message.mine}><p>{message.mine ? "You removed a message." : `${message.author} removed a message.`}</p></li>;
  return <li className="chat-message" data-mine={message.mine}>
    {showAuthor && !message.mine && <span className="chat-author">{message.author}</span>}
    <div className="chat-row">
      <div className="chat-bubble">
        {message.mine && <span className="visually-hidden">You: </span>}
        {message.file && (message.file.image
          ? <a href={`/chat-file/${message.id}`} target="_blank" rel="noopener" className="chat-photo">
            {/* A private file streamed through this session, so the image optimizer can't fetch it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/chat-file/${message.id}`} alt={`Picture: ${message.file.name}`} loading="lazy" /></a>
          : <a href={`/chat-file/${message.id}`} className="chat-file" download><Download size={16} aria-hidden="true" /><span>{message.file.name}<small>{fileSize(message.file.size)}</small></span></a>)}
        {editing ? <form className="chat-edit" onSubmit={async (event) => {
          event.preventDefault();
          if (await apply(editMessage(message.id, String(new FormData(event.currentTarget).get("message") ?? "")))) { setEditing(false); setTools(false); }
        }}>
          <label><span className="visually-hidden">Change your message</span>
            <textarea name="message" rows={3} maxLength={10000} defaultValue={message.body ?? ""} autoFocus required={!message.file} /></label>
          <div className="form-actions"><Button type="button" size="compact" onClick={() => setEditing(false)}>Cancel</Button>
            <Button variant="primary" size="compact" disabled={busy}>{busy ? "Saving…" : "Save"}</Button></div>
        </form> : message.body && <Body text={message.body} />}
      </div>
      <IconButton type="button" className="chat-tools-toggle" aria-label={`Options for this message from ${message.mine ? "you" : message.author}`} aria-expanded={tools} onClick={() => setTools(!tools)}><SmilePlus size={16} /></IconButton>
    </div>
    {tools && !editing && <div className="chat-tools">
      {chatReactions.map((emoji) => <button key={emoji} type="button" className="chat-emoji" disabled={busy} aria-label={`React with ${emoji}`} onClick={() => react(emoji)}>{emoji}</button>)}
      {message.mine && <>
        <Button type="button" variant="ghost" size="compact" onClick={() => setEditing(true)}><Pencil size={16} /> Edit</Button>
        <DeleteDialog quiet label="Remove" submitLabel="Remove" title="Remove this message?" description="Its text and file are deleted for everyone. A line saying you removed a message stays. This can't be undone."
          action={async (state, data) => {
            const result = await removeMessage(message.id, state, data);
            if (result.saved) { onUpdate({ ...message, body: null, file: null, reactions: [], removed: true }); changed(); }
            return result;
          }} />
      </>}
    </div>}
    {message.reactions.length > 0 && <div className="chat-reactions">{message.reactions.map((reaction) =>
      <button key={reaction.emoji} type="button" aria-pressed={reaction.mine} disabled={busy} title={reaction.names} aria-label={`${reaction.emoji} from ${reaction.names}`} onClick={() => react(reaction.emoji)}>{reaction.emoji} {reaction.count}</button>)}</div>}
    <span className="chat-meta"><time dateTime={message.at}>{clock(message.at)}</time>{message.edited && " · edited"}</span>
  </li>;
}

/** One conversation. Checks for new messages every 5 seconds while the page is visible. */
export function Conversation({ initial }: { initial: ChatFeed }) {
  const id = initial.data.id;
  const uploadTypes = useUploadTypes(["gif"]);
  const [room, setRoom] = useState(initial.data);
  const [messages, setMessages] = useState(initial.messages);
  const [more, setMore] = useState(initial.has_more);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [gone, setGone] = useState(false);
  const [sending, setSending] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const atBottom = useRef(true);
  const older = useRef<number | null>(null);
  const read = useRef(0);
  const lastId = messages.at(-1)?.id ?? 0;

  const load = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    const response = await fetch(`/chat-feed/${id}`).catch(() => null);
    if (response?.status === 404) { setGone(true); return; }
    if (!response?.ok) return;
    const feed = await response.json().catch(() => null) as ChatFeed | null;
    if (feed) { setRoom(feed.data); setMessages((current) => merge(current, feed.messages)); }
  }, [id]);

  useEffect(() => {
    if (gone) return;
    const timer = window.setInterval(load, 5_000);
    document.addEventListener("visibilitychange", load);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [load, gone]);

  // Reading: the newest message on a visible page counts as seen.
  useEffect(() => {
    if (!lastId || lastId <= read.current || document.visibilityState !== "visible") return;
    read.current = lastId;
    markRead(id, lastId).then(changed);
  }, [id, lastId, room]);

  // Stay at the newest message unless the person scrolled up; keep the place when older ones load above.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    if (older.current !== null) { box.scrollTop = box.scrollHeight - older.current; older.current = null; }
    else if (atBottom.current) box.scrollTop = box.scrollHeight;
  }, [messages]);

  async function loadOlder() {
    if (!messages.length) return;
    setLoadingMore(true);
    const response = await fetch(`/chat-feed/${id}?before=${messages[0].id}`).catch(() => null);
    const feed = response?.ok ? await response.json().catch(() => null) as ChatFeed | null : null;
    setLoadingMore(false);
    if (!feed) { setError("Older messages could not be loaded. Try again."); return; }
    const box = scroller.current;
    older.current = box ? box.scrollHeight - box.scrollTop : null;
    setMessages((current) => merge(feed.messages, current));
    setMore(feed.has_more);
  }

  function attach(next: File | null | undefined) {
    if (next && next.size > chatFileLimit) { setError("Files can be up to 10 MB."); return; }
    setError("");
    setFile(next ?? null);
    if (picker.current) picker.current.value = "";
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.current?.value.trim() ?? "";
    if (sending || (!value && !file)) return;
    const data = new FormData();
    data.set("message", value);
    if (file) data.set("file", file);
    setSending(true);
    const state = await sendMessage(id, data).catch((): ChatMessageState => ({ message: "That didn't go through. Try again." }));
    setSending(false);
    if (!state.sent) { setError(state.message ?? "That didn't go through. Try again."); return; }
    const sent = state.sent;
    if (text.current) text.current.value = "";
    setFile(null);
    setError("");
    atBottom.current = true;
    setMessages((current) => merge(current, [sent]));
    changed();
    text.current?.focus();
  }

  function onKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends with a keyboard; on a phone it starts a new line and the button sends.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || !window.matchMedia("(pointer: fine)").matches) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }
  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = event.clipboardData.files[0];
    if (pasted) { event.preventDefault(); attach(pasted); }
  }

  const others = room.members.filter((member) => member.name !== room.name);
  const last = messages.at(-1);
  const seenBy = last?.mine && !last.removed ? room.members.filter((member) => member.last_read_id >= last.id).length - 1 : 0;

  return <section className="chat-room panel" aria-label={`Conversation: ${room.name}`}>
    <header className="chat-room-head">
      <Link href="/admin/chat" className="back-link chat-back">All conversations</Link>
      <div><h2>{room.name}</h2>{room.kind === "group" && <p>{others.map((member) => member.name).join(", ")}</p>}</div>
      {room.kind === "group" && <Link href={`/admin/chat/${id}/settings`} className="icon-button" aria-label="Group details"><Settings size={18} /></Link>}
    </header>
    <div className="chat-scroll" ref={scroller} tabIndex={0} role="region" aria-label="Messages"
      onScroll={(event) => { const box = event.currentTarget; atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80; }}>
      {more && <div className="chat-older"><Button type="button" size="compact" disabled={loadingMore} onClick={loadOlder}>{loadingMore ? "Loading…" : "Older messages"}</Button></div>}
      {messages.length === 0 && <p className="chat-list-empty">No messages yet. Say hello.</p>}
      <ol className="chat-messages" role="log" aria-live="polite" aria-relevant="additions">{messages.flatMap((message, index) => {
        const previous = messages[index - 1];
        const newDay = !previous || chatDay(previous.at) !== chatDay(message.at);
        return [
          newDay && <li key={`day-${message.id}`} className="chat-day"><span>{chatDayLabel(message.at)}</span></li>,
          <Message key={message.id} message={message} showAuthor={room.kind === "group" && (newDay || previous.author !== message.author || previous.mine)} onError={setError}
            onUpdate={(next) => setMessages((current) => merge(current, [next]))} />,
        ];
      })}</ol>
      {seenBy > 0 && <p className="chat-seen">{room.kind === "direct" ? "Seen" : `Seen by ${seenBy}`}</p>}
    </div>
    {error && <p className="notice error chat-notice" role="alert">{error}</p>}
    {gone ? <p className="notice warning chat-notice" role="status">You are no longer in this conversation.</p>
      : !room.can_send ? <p className="notice info chat-notice">Nobody else in this conversation can sign in any more, so it is read-only.</p>
        : <form className="chat-compose" onSubmit={submit}>
          {file && <p className="chat-attached"><Paperclip size={14} aria-hidden="true" /><span>{file.name} ({fileSize(file.size)})</span>
            <IconButton type="button" aria-label="Take the file off" onClick={() => attach(null)}><X size={14} /></IconButton></p>}
          <input ref={picker} type="file" name="file" accept={uploadTypes.accept} className="visually-hidden" tabIndex={-1} aria-label="Choose a file" onChange={(event) => { const next = event.target.files?.[0]; if (next) attach(next); }} />
          <IconButton type="button" aria-label="Attach a file" onClick={() => picker.current?.click()}><Paperclip size={18} /></IconButton>
          <label><span className="visually-hidden">Message</span>
            <textarea ref={text} name="message" rows={1} maxLength={10000} placeholder={`Message ${room.name}`} onKeyDown={onKey} onPaste={onPaste} /></label>
          <button type="submit" className="button primary chat-send" disabled={sending} aria-label="Send"><SendHorizontal size={18} aria-hidden="true" /></button>
        </form>}
  </section>;
}
