"use client";

import { useEffect, useId, useRef, useState } from "react";
import styles from "./ChatPanel.module.css";

export interface ChatMessage {
  id: number;
  mine: boolean;
  text: string;
}

export default function ChatPanel({
  messages,
  connected,
  videoBusy,
  onSend,
  onStartVideo,
  onEnd,
}: {
  messages: ChatMessage[];
  connected: boolean;
  videoBusy: boolean;
  onSend: (text: string) => void;
  onStartVideo: () => void;
  onEnd: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [minimizedAt, setMinimizedAt] = useState<number | null>(null);
  const panelId = useId();
  const endRef = useRef<HTMLDivElement>(null);
  const minimizeRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  const minimized = minimizedAt !== null;
  const unread = minimizedAt === null ? 0 : messages.slice(minimizedAt).filter((message) => !message.mine).length;

  useEffect(() => {
    if (!minimized) endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, minimized]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (minimized ? restoreRef : minimizeRef).current?.focus();
  }, [minimized]);

  function toggleChat() {
    moveFocus.current = true;
    setMinimizedAt(minimized ? null : messages.length);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !connected) return;
    onSend(text);
    setDraft("");
  }

  return (
    <>
      {minimized && (
        <button
          ref={restoreRef}
          type="button"
          className={`action action-secondary ${styles.restore}`}
          aria-controls={panelId}
          aria-expanded={false}
          onClick={toggleChat}
        >
          Open chat
          {unread > 0 && <span className={styles.unread} aria-label={`${unread} unread`}>{unread}</span>}
        </button>
      )}
      <section id={panelId} className={`chat-panel ${styles.panel}`} hidden={minimized} aria-label="Private conversation">
        <header className={`chat-header ${styles.header}`}>
          <span className="conversation-icon" aria-hidden="true">◎</span>
          <div className="chat-heading">
            <h2>Private chat</h2>
            <p role="status">{connected ? "Connected" : "Connecting…"}</p>
          </div>
          <button className="action action-secondary" onClick={onStartVideo} disabled={!connected || videoBusy}>Video</button>
          <button className="action action-danger" onClick={onEnd}>End</button>
          <button
            ref={minimizeRef}
            type="button"
            className={`action action-secondary ${styles.minimize}`}
            title="Minimize chat"
            aria-label="Minimize chat"
            aria-controls={panelId}
            aria-expanded={true}
            onClick={toggleChat}
          >
            <span aria-hidden="true" />
          </button>
        </header>

        <div className="chat-history" role="log" aria-label="Messages">
          {messages.length === 0 && (
            <div className="chat-empty">
              <p>{connected ? "It starts with hello." : "Opening your conversation…"}</p>
              <span>Messages go directly between you and your peer.</span>
            </div>
          )}
          {messages.map((message) => (
            <div key={message.id} className="chat-bubble" data-mine={message.mine}>
              <span className="sr-only">{message.mine ? "You: " : "Peer: "}</span>
              {message.text}
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form onSubmit={submit} className="chat-form">
          <input
            aria-label="Message"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={connected ? "Write a message…" : "Connecting…"}
            disabled={!connected}
          />
          <button type="submit" disabled={!connected || !draft.trim()} className="action action-primary">Send</button>
        </form>
      </section>
    </>
  );
}
