"use client";

import { useState, useTransition } from "react";
import Link from "@/platform/link";
import { useRouter } from "@/platform/router";
import { GripVertical } from "lucide-react";
import { ProposalParty } from "./proposals-table";
import { useT } from "@/components/i18n-provider";
import { moveProposal } from "@/lib/agreement-actions";
import type { Agreement } from "@/lib/agreements";
import { boardStates, proposalParams, proposalPill, proposalStates, type BoardState, type ProposalColumn, type ProposalFilters } from "@/lib/proposal-list";
import { formatDay, usd } from "@/lib/sales";

/**
 * Proposals in columns, like the legacy pipeline. Drag a card to another column, or use its "Move to" list (keyboard
 * and touch). The API decides what can move: one the customer signed stays where it is.
 */
export function ProposalBoard({ columns: start, filters, canManage }: { columns: ProposalColumn[]; filters: ProposalFilters; canManage: boolean }) {
  const t = useT();
  const router = useRouter();
  const [columns, setColumns] = useState(start);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<BoardState | null>(null);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, startMove] = useTransition();
  const movable = (proposal: Agreement) => canManage && !(proposal.status === "accepted" && !proposal.marked_signed_at);

  function move(id: number, to: BoardState) {
    const from = columns.find(({ proposals }) => proposals.some((item) => item.id === id));
    const proposal = from?.proposals.find((item) => item.id === id);
    if (!from || !proposal || from.state === to || busy) return;
    const before = columns;
    setColumns(columns.map((column) => column.state === from.state ? { ...column, count: column.count - 1, total_cents: column.total_cents - proposal.value_cents, proposals: column.proposals.filter((item) => item.id !== id) }
      : column.state === to ? { ...column, count: column.count + 1, total_cents: column.total_cents + proposal.value_cents, proposals: [proposal, ...column.proposals] } : column));
    startMove(async () => {
      const result = await moveProposal(id, proposal.revision ?? 1, to);
      if (result.saved) {
        setMessage({ bad: false, text: t("{name} moved to {status}.", { name: proposal.title, status: t(proposalStates[to]) }) });
        router.refresh();
      } else {
        setColumns(before);
        setMessage({ bad: true, text: `${proposal.title}: ${t(result.message ?? "The change could not be saved. Try again.")}` });
      }
    });
  }

  return <>
    {message && <p className={message.bad ? "notice error" : "visually-hidden"} role={message.bad ? "alert" : "status"}>{message.text}</p>}
    <div className="lead-board proposal-board" role="group" aria-label={t("Proposals by status")}>
      {columns.map((column) => <section key={column.state} className={`board-column${over === column.state ? " is-over" : ""}`} aria-label={t("{status}, {count} proposals", { status: t(proposalStates[column.state]), count: column.count })}
        onDragOver={(event) => { if (dragging !== null) { event.preventDefault(); setOver(column.state); } }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null); }}
        onDrop={(event) => { event.preventDefault(); setOver(null); if (dragging !== null) move(dragging, column.state); setDragging(null); }}>
        <header className="board-column-head"><span className={`pill ${proposalPill[column.state]}`}>{t(proposalStates[column.state])}</span><span className="board-count">{column.count}</span></header>
        <p className="board-sum">{usd(column.total_cents)}</p>
        <div className="board-cards">
          {column.proposals.map((proposal) => <article key={proposal.id} className={`board-card${dragging === proposal.id ? " is-dragging" : ""}`} draggable={movable(proposal)}
            onDragStart={(event) => { setDragging(proposal.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(proposal.id)); }}
            onDragEnd={() => { setDragging(null); setOver(null); }}>
            <div className="proposal-card-top"><Link className="lead-link" href={`/admin/proposals/${proposal.id}`}><strong>{proposal.title}</strong></Link>{movable(proposal) && <GripVertical size={16} className="board-grip" aria-hidden="true" />}</div>
            <p className="proposal-card-total">{usd(proposal.value_cents)}</p>
            <p className="board-meta"><ProposalParty proposal={proposal} /></p>
            <p className="board-meta">{[proposal.number, proposal.valid_until && t("Open until {date}", { date: formatDay(proposal.valid_until, undefined, t.locale) }), proposal.assigned_to?.name].filter(Boolean).join(" · ")}</p>
            {proposal.expired && <span className="pill pill-closed">{t("Expired")}</span>}
            {proposal.tags?.length ? <span className="pill-row">{proposal.tags.map((tag) => <span key={tag} className="pill">{tag}</span>)}</span> : null}
            {movable(proposal) && <label className="board-move"><span>{t("Move to")}</span>
              <select value={column.state} disabled={busy} onChange={(event) => move(proposal.id, event.target.value as BoardState)} aria-label={t("Move {name} to another status", { name: proposal.title })}>
                {boardStates.map((state) => <option key={state} value={state}>{t(proposalStates[state])}</option>)}</select></label>}
          </article>)}
          {column.proposals.length === 0 && <p className="board-empty">{canManage ? t("Drop a proposal here") : t("None")}</p>}
          {column.count > column.proposals.length && <Link className="board-more" href={`/admin/proposals?${proposalParams({ ...filters, state: column.state })}`}>{t("View all {total} in the list", { total: column.count })}</Link>}
        </div>
      </section>)}
    </div>
  </>;
}
