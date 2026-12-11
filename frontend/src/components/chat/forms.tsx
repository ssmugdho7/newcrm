"use client";

import { useActionState, useState, useTransition } from "react";
import { LogOut, Search } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteGroup, leaveGroup, openConversation, saveGroup } from "@/lib/chat-actions";
import type { ChatRoom } from "@/lib/chat";
import { initials } from "@/lib/crm";

type Person = { id: number; name: string };

/** Message one person: choosing a name opens the conversation. */
export function PersonPicker({ people }: { people: Person[] }) {
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const shown = people.filter((person) => person.name.toLowerCase().includes(filter.trim().toLowerCase()));
  return <Panel className="lead-form"><h2>Message one person</h2>
    <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">Find a person</span>
      <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Find a person…" /></label>
    {message && <p className="notice error" role="alert">{message}</p>}
    <ul className="chat-people">{shown.map((person) => <li key={person.id}>
      <button type="button" disabled={pending} onClick={() => start(async () => { const state = await openConversation(person.id); if (state?.message) setMessage(state.message); })}>
        <span className="avatar" aria-hidden="true">{initials(person.name)}</span>{person.name}</button></li>)}</ul>
    {shown.length === 0 && <p className="muted">{people.length ? "Nobody matches that name." : "There is nobody else on the team yet."}</p>}
  </Panel>;
}

export function GroupForm({ room, people }: { room?: ChatRoom; people: Person[] }) {
  const [state, action, pending] = useActionState(saveGroup.bind(null, room?.id ?? null), {});
  const [filter, setFilter] = useState("");
  const chosen = new Set(room?.members.map((member) => member.id));
  const needle = filter.trim().toLowerCase();
  return <Panel className="lead-form"><h2>{room ? "Name and people" : "Start a group"}</h2>
    <form action={action} className="form-stack">
      <label className="field">Group name<input name="name" required maxLength={120} defaultValue={room?.name} placeholder="Marketing team" aria-invalid={Boolean(state.fields?.name) || undefined} /></label>
      <fieldset className="checkbox-group training-members"><legend>People</legend>
        <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">Find a staff member</span>
          <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Find a staff member…" /></label>
        <div className="training-member-list">{people.map((person) => <label key={person.id} className="checkbox-row" hidden={needle !== "" && !person.name.toLowerCase().includes(needle)}>
          <input type="checkbox" name="member_ids" value={person.id} defaultChecked={chosen.has(person.id)} /> {person.name}</label>)}</div>
        <small className="field-hint">You are always in the group. People added later can read its earlier messages.</small>
      </fieldset>
      {state.message && <p className="notice error" role="alert">{state.message}</p>}
      <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? "Saving…" : room ? "Save group" : "Start group"}</Button></div>
    </form></Panel>;
}

export function GroupExit({ room }: { room: ChatRoom }) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  return <Panel className="lead-form"><h2>Leave{room.can_manage && " or delete"}</h2>
    <p className="muted">If you leave, the group disappears from your list until someone adds you again.</p>
    {message && <p className="notice error" role="alert">{message}</p>}
    <div className="chat-exit">
      <Button type="button" disabled={pending} onClick={() => start(async () => { const state = await leaveGroup(room.id); if (state?.message) setMessage(state.message); })}><LogOut size={16} aria-hidden="true" /> {pending ? "Leaving…" : "Leave group"}</Button>
      {room.can_manage && <DeleteDialog quiet label="Delete group" title={`Delete “${room.name}”?`} description="Every message and file in this group is deleted for everyone. This can't be undone." action={deleteGroup.bind(null, room.id)} />}
    </div></Panel>;
}
