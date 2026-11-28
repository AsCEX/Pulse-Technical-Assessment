"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AVATAR_COLORS, type AvatarProfile } from "@/lib/avatar";
import {
  STAR_COLUMNS, STAR_LIMIT, STAR_ROWS, type Constellation, type ConstellationMove,
} from "@/lib/constellation";
import styles from "./ConstellationPanel.module.css";

const CELLS = Array.from({ length: STAR_COLUMNS * STAR_ROWS }, (_, index) => index);
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

export default function ConstellationPanel({ round, color, connected, onMove }: {
  round: Constellation | null;
  color: AvatarProfile["color"];
  connected: boolean;
  onMove: (move: ConstellationMove) => void;
}) {
  const [collapsedRound, setCollapsedRound] = useState<string | null>(null);
  const [focusCell, setFocusCell] = useState(0);
  const [remaining, setRemaining] = useState(30);
  const cellRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const deadline = round?.phase === "drawing" ? round.endsAt : null;

  useEffect(() => {
    if (deadline === null) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const interval = window.setInterval(tick, 200);
    return () => window.clearInterval(interval);
  }, [deadline]);

  if (!round) {
    return (
      <div className={styles.launcher}>
        <button
          type="button"
          className={`action action-secondary ${styles.inviteButton}`}
          disabled={!connected}
          onClick={() => onMove({ id: crypto.randomUUID(), kind: "invite", color })}
        >
          <span aria-hidden="true">✦</span> Shared Constellation
        </button>
      </div>
    );
  }

  if (round.phase === "inviting") {
    return (
      <section className={styles.activity} aria-label="Constellation invitation">
        <p className={styles.title}><span aria-hidden="true">✦</span> Shared Constellation</p>
        <p className={styles.description} role="status">
          {round.host ? "Waiting for your guest to join the drawing." : "Your guest invited you to take turns placing stars for 30 seconds."}
        </p>
        <div className={styles.actions}>
          {!round.host && (
            <button type="button" className="action action-primary" onClick={() => onMove({ id: round.id, kind: "accept", color })}>
              Draw together
            </button>
          )}
          <button type="button" className="action action-secondary" onClick={() => onMove({ id: round.id, kind: "dismiss" })}>
            {round.host ? "Cancel invite" : "Decline"}
          </button>
        </div>
      </section>
    );
  }

  const drawing = round.phase === "drawing";
  const collapsed = collapsedRound === round.id;
  const myTurn = connected && drawing && remaining > 0 && round.stars.length < STAR_LIMIT &&
    round.host === (round.stars.length % 2 === 0);
  const occupied = new Map(round.stars.map((cell, turn) => [cell, turn]));
  const colors = [AVATAR_COLORS[round.hostColor], AVATAR_COLORS[round.guestColor]];

  return (
    <section className={styles.activity} aria-label="Shared Constellation">
      <button
        type="button"
        className={styles.summary}
        aria-expanded={!collapsed}
        onClick={() => setCollapsedRound(collapsed ? null : round.id)}
      >
        <span className={styles.title}><span aria-hidden="true">✦</span> {drawing ? "Shared Constellation" : "Your shared constellation"}</span>
        <span className={styles.summaryEnd}>
          {drawing && <span className={styles.timer} aria-hidden="true">{remaining}s</span>}
          <span aria-hidden="true">{collapsed ? "+" : "−"}</span>
        </span>
      </button>
      {!collapsed && (
        <>
          <p className={styles.description} role="status">
            {drawing ? myTurn ? "Your turn. Choose a spot for a star." : remaining === 0 || round.stars.length === STAR_LIMIT
              ? "Finishing the drawing…" : "Waiting for your guest to place a star."
              : round.stars.length ? "Pinned here until your chat ends." : "Time’s up. No stars were placed."}
          </p>
          {(drawing || round.stars.length > 0) && (
            <div className={styles.board} role="group" aria-label="Constellation starfield">
              {round.stars.slice(1).map((cell, index) => {
                const previous = round.stars[index];
                const x = previous % STAR_COLUMNS;
                const y = Math.floor(previous / STAR_COLUMNS);
                const dx = cell % STAR_COLUMNS - x;
                const dy = Math.floor(cell / STAR_COLUMNS) - y;
                const lineStyle: CSSProperties = {
                  left: `${(x + 0.5) / STAR_COLUMNS * 100}%`,
                  top: `${(y + 0.5) / STAR_ROWS * 100}%`,
                  width: `${Math.hypot(dx, dy) / STAR_COLUMNS * 100}%`,
                  rotate: `${Math.atan2(dy, dx)}rad`,
                };
                return <span key={cell} className={styles.line} style={lineStyle} aria-hidden="true" />;
              })}
              {CELLS.map((cell) => {
                const turn = occupied.get(cell);
                const x = cell % STAR_COLUMNS;
                const y = Math.floor(cell / STAR_COLUMNS);
                const starStyle = turn === undefined ? undefined : { color: colors[turn % 2] };
                if (!drawing) {
                  return <span key={cell} className={styles.cell} style={starStyle} aria-hidden="true">{turn === undefined ? "" : "✦"}</span>;
                }
                return (
                  <button
                    key={cell}
                    type="button"
                    ref={(button) => { cellRefs.current[cell] = button; }}
                    className={styles.cell}
                    style={starStyle}
                    tabIndex={focusCell === cell ? 0 : -1}
                    aria-disabled={!myTurn || turn !== undefined}
                    aria-label={`Row ${y + 1}, column ${x + 1}${turn === undefined ? "" : ", star placed"}`}
                    onFocus={() => setFocusCell(cell)}
                    onClick={() => {
                      if (myTurn && turn === undefined) {
                        onMove({ id: round.id, kind: "star", cell, turn: round.stars.length });
                      }
                    }}
                    onKeyDown={(event) => {
                      const arrow = Object.hasOwn(ARROWS, event.key) ? ARROWS[event.key] : undefined;
                      if (!arrow) return;
                      event.preventDefault();
                      const nextX = Math.max(0, Math.min(STAR_COLUMNS - 1, x + arrow[0]));
                      const nextY = Math.max(0, Math.min(STAR_ROWS - 1, y + arrow[1]));
                      cellRefs.current[nextY * STAR_COLUMNS + nextX]?.focus();
                    }}
                  >
                    <span aria-hidden="true">{turn === undefined ? "·" : "✦"}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
