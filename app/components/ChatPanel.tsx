"use client";

import { useEffect, useRef, useState } from "react";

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
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !connected) return;
    onSend(text);
    setDraft("");
  }

  return (
    <section className="chat-panel" aria-label="Private conversation">
      <header className="chat-header">
        <span className="conversation-icon" aria-hidden="true">◎</span>
        <div className="chat-heading">
          <h2>Private chat</h2>
          <p role="status">{connected ? "Connected" : "Connecting…"}</p>
        </div>
        <button className="action action-secondary" onClick={onStartVideo} disabled={!connected || videoBusy}>Video</button>
        <button className="action action-danger" onClick={onEnd}>End</button>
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
  );
}
