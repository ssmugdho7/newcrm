"use client";

import { useActionState, useState } from "react";
import { Plus, Save, Search, Send, X } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { findTelegramChats, saveTelegramSettings, sendTelegramTest, type TelegramState } from "@/lib/telegram-actions";
import { MAX_TELEGRAM_CHATS, type TelegramChat, type TelegramSettings } from "@/lib/telegram";

type Row = TelegramChat & { key: number };

export function TelegramSettingsForm({ settings }: { settings: TelegramSettings }) {
  const [state, action, pending] = useActionState<TelegramState, FormData>(saveTelegramSettings.bind(null, settings.events.map((event) => event.key)), {});
  const [found, find, finding] = useActionState<TelegramState>(findTelegramChats, {});
  const [rows, setRows] = useState<Row[]>(() => {
    const saved = settings.chats.map((chat, index) => ({ ...chat, key: index }));
    return saved.length ? saved : [{ id: "", name: "", key: 0 }];
  });
  const [nextKey, setNextKey] = useState(rows.length);
  const error = (name: string) => state.fields?.[name]?.[0];
  const full = rows.length >= MAX_TELEGRAM_CHATS;

  const addRow = (chat: TelegramChat = { id: "", name: "" }) => {
    const empty = rows.findIndex((row) => row.id === "");
    if (empty >= 0) setRows(rows.map((row, index) => (index === empty ? { ...row, ...chat } : row)));
    else if (!full) setRows([...rows, { ...chat, key: nextKey }]);
    setNextKey(nextKey + 1);
  };
  const update = (index: number, change: Partial<TelegramChat>) => setRows(rows.map((row, at) => (at === index ? { ...row, ...change } : row)));
  const remove = (index: number) => setRows(rows.length === 1 ? [{ id: "", name: "", key: nextKey }] : rows.filter((_, at) => at !== index));

  return <div className="form-stack telegram-settings">
    <form action={action} className="form-stack">
      <Panel className="lead-form">
        <h2>Chats</h2>
        <p className="muted">Alerts go to every chat here: a group, a channel or one person. Add the bot to the group first.</p>
        <ul className="telegram-chats">
          {rows.map((row, index) => <li key={row.key}>
            <label className="field">Chat ID<input name="chat_id" value={row.id} maxLength={40} inputMode="text" placeholder="-1001234567890" onChange={(event) => update(index, { id: event.target.value })}
              aria-invalid={Boolean(error(`chats.${index}.id`))} aria-describedby={error(`chats.${index}.id`) ? `chat-${row.key}-error` : undefined} /></label>
            <label className="field">Name<input name="chat_name" value={row.name} maxLength={80} placeholder="Office group" onChange={(event) => update(index, { name: event.target.value })} /></label>
            <Button type="button" size="compact" className="telegram-remove" onClick={() => remove(index)} aria-label={`Remove chat ${row.name || row.id || index + 1}`}><X size={16} aria-hidden="true" /></Button>
            {error(`chats.${index}.id`) && <small id={`chat-${row.key}-error`} className="field-error">{error(`chats.${index}.id`)}</small>}
          </li>)}
        </ul>
        {!full && <Button type="button" size="compact" onClick={() => addRow()}><Plus size={16} aria-hidden="true" /> Add a chat</Button>}
      </Panel>
      <Panel className="lead-form">
        <h2>What to send</h2>
        <fieldset className="permission-grid">
          <legend>Send an alert for</legend>
          {settings.events.map((event) => <label key={event.key} className="permission-option">
            <input type="checkbox" name="events" value={event.key} defaultChecked={event.enabled} />
            <span><strong>{event.label}</strong><small>{event.description}</small></span>
          </label>)}
        </fieldset>
      </Panel>
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
      <div className="form-actions"><Button variant="primary" disabled={pending}><Save size={16} aria-hidden="true" /> {pending ? "Saving…" : "Save alerts"}</Button></div>
    </form>

    {settings.configured && <Panel className="lead-form">
      <h2>Find a chat ID</h2>
      <p className="muted">Send the bot any message, or post in the group after adding it. Chats from the last 24 hours show here.</p>
      <form action={find}><Button type="submit" size="compact" disabled={finding}><Search size={16} aria-hidden="true" /> {finding ? "Looking…" : "Look for chats"}</Button></form>
      {found.message && <p className={found.saved ? "notice" : "notice error"} role={found.saved ? "status" : "alert"}>{found.message}</p>}
      {Boolean(found.chats?.length) && <ul className="telegram-found">{found.chats!.map((chat) => <li key={chat.id}>
        <span><strong>{chat.name || "Unnamed chat"}</strong><small>{chat.type} · {chat.id}</small></span>
        <Button type="button" size="compact" disabled={rows.some((row) => row.id === chat.id) || (full && rows.every((row) => row.id !== ""))}
          onClick={() => addRow({ id: chat.id, name: chat.name })}>{rows.some((row) => row.id === chat.id) ? "Added" : "Use this chat"}</Button>
      </li>)}</ul>}
      {Boolean(found.chats?.length) && <p className="field-hint">Then save the alerts above.</p>}
    </Panel>}

    {settings.configured && settings.chats.length > 0 && <TestForm settings={settings} />}
  </div>;
}

function TestForm({ settings }: { settings: TelegramSettings }) {
  const [state, action, pending] = useActionState<TelegramState, FormData>(sendTelegramTest, {});
  return <Panel className="lead-form">
    <h2>Send a test</h2>
    <form action={action} className="telegram-test">
      <label className="field">Saved chat<select name="test_chat_id" defaultValue={settings.chats[0]?.id}>
        {settings.chats.map((chat) => <option key={chat.id} value={chat.id}>{chat.name || chat.id}</option>)}
      </select></label>
      <Button type="submit" disabled={pending}><Send size={16} aria-hidden="true" /> {pending ? "Sending…" : "Send test"}</Button>
    </form>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
  </Panel>;
}
