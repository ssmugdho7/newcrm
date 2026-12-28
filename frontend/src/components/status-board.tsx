"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "@/platform/link";
import { useRouter } from "@/platform/router";
import { GripVertical } from "lucide-react";
import { useT } from "@/components/i18n-provider";

export type BoardCard = { id: number; name: string; href: string; movable: boolean; /** Left of the name, such as initials. */ mark?: ReactNode; /** Under the name. */ note?: ReactNode; body: ReactNode };
export type StatusColumn = { key: string; name: string; pill: string; cards: BoardCard[]; total: number; sum?: string; moreHref: string };
type Props = { label: string; columns: StatusColumn[]; move: (id: number, to: string) => Promise<{ message?: string; saved?: boolean }>; dropText: string };

/**
 * Records in a column per status. Drag a card to another column, or use its "Move to" list (keyboard and touch).
 * Both call the same server action as the list, so permissions and validation stay in the API.
 */
export function StatusBoard({ label, columns: initial, move: save, dropText }: Props) {
  const t = useT();
  const router = useRouter();
  const [columns, setColumns] = useState(initial);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [, startTransition] = useTransition();

  function move(id: number, to: string) {
    const from = columns.find(({ cards }) => cards.some((card) => card.id === id));
    const card = from?.cards.find((item) => item.id === id);
    if (!from || !card || from.key === to) return;
    const previous = columns;
    setColumns(columns.map((column) => column.key === from.key ? { ...column, cards: column.cards.filter((item) => item.id !== id), total: column.total - 1 }
      : column.key === to ? { ...column, cards: [card, ...column.cards], total: column.total + 1 } : column));
    startTransition(async () => {
      const result = await save(id, to);
      if (!result.saved) {
        setColumns(previous);
        setMessage({ bad: true, text: `${card.name}: ${t(result.message ?? "The change could not be saved. Try again.")}` });
      } else {
        setMessage({ bad: false, text: t("{name} moved to {status}.", { name: card.name, status: columns.find(({ key }) => key === to)?.name ?? to }) });
        router.refresh();
      }
    });
  }

  return <>
    {message && <p className={message.bad ? "notice error" : "visually-hidden"} role={message.bad ? "alert" : "status"}>{message.text}</p>}
    <div className="lead-board" role="group" aria-label={label}>
      {columns.map((column) => <section key={column.key} className={`board-column${over === column.key ? " is-over" : ""}`} aria-label={`${column.name}, ${column.total}`}
        onDragOver={(event) => { if (dragging !== null) { event.preventDefault(); setOver(column.key); } }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null); }}
        onDrop={(event) => { event.preventDefault(); setOver(null); if (dragging !== null) move(dragging, column.key); setDragging(null); }}>
        <header className="board-column-head"><span className={column.pill}>{column.name}</span><span className="board-count">{column.total}</span></header>
        {column.sum && <p className="board-sum">{column.sum}</p>}
        <div className="board-cards">
          {column.cards.map((card) => <article key={card.id} className={`board-card${dragging === card.id ? " is-dragging" : ""}`} draggable={card.movable}
            onDragStart={(event) => { setDragging(card.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(card.id)); }}
            onDragEnd={() => { setDragging(null); setOver(null); }}>
            <div className={card.mark ? "board-card-top" : "proposal-card-top"}>{card.mark}
              <div><Link className="lead-link" href={card.href}><strong>{card.name}</strong></Link>{card.note && <small>{card.note}</small>}</div>
              {card.movable && <GripVertical size={16} className="board-grip" aria-hidden="true" />}</div>
            {card.body}
            {card.movable && <label className="board-move"><span>{t("Move to")}</span>
              <select value={column.key} onChange={(event) => move(card.id, event.target.value)} aria-label={t("Move {name} to another status", { name: card.name })}>
                {columns.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}</select></label>}
          </article>)}
          {column.cards.length === 0 && <p className="board-empty">{dropText}</p>}
          {column.total > column.cards.length && <Link className="board-more" href={column.moreHref}>{t("View all {total} in the list", { total: column.total })}</Link>}
        </div>
      </section>)}
    </div>
  </>;
}
