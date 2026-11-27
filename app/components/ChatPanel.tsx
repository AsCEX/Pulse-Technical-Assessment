"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./ChatPanel.module.css";

const CHAT_EMOJIS = [
  ["👋", "Wave"], ["😊", "Smile"], ["😂", "Laugh"], ["🥹", "Holding back tears"],
  ["💜", "Purple heart"], ["✨", "Sparkles"], ["🙌", "Raised hands"], ["👍", "Thumbs up"],
  ["🌍", "Globe"], ["🦊", "Fox"], ["🐸", "Frog"], ["🎉", "Party popper"],
];

const ONION_HEAD_STICKERS = [
  ["hi", "Wave"], ["happy", "Happy"], ["cheer", "Cheer"], ["love", "Love"],
  ["shock", "Surprised"], ["crying", "Crying"], ["cool", "Cool"], ["embarrassed", "Embarrassed"],
] as const;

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
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"emoji" | "gif">("emoji");
  const [minimizedAt, setMinimizedAt] = useState<number | null>(null);
  const panelId = useId();
  const emojiId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const emojiButtonRef = useRef<HTMLButtonElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (emojiOpen) emojiPickerRef.current?.querySelector("button")?.focus();
  }, [emojiOpen]);

  function toggleChat() {
    moveFocus.current = true;
    setEmojiOpen(false);
    setMinimizedAt(minimized ? null : messages.length);
  }

  function insertEmoji(emoji: string) {
    const input = inputRef.current;
    if (!input || !connected) return;
    const start = input.selectionStart ?? draft.length;
    const end = input.selectionEnd ?? start;
    setDraft(draft.slice(0, start) + emoji + draft.slice(end));
    setEmojiOpen(false);
    input.focus();
    requestAnimationFrame(() => {
      inputRef.current?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  function sendSticker(id: string) {
    if (!connected) return;
    onSend(`:onion-${id}:`);
    setEmojiOpen(false);
    emojiButtonRef.current?.focus();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !connected) return;
    onSend(text);
    setDraft("");
    setEmojiOpen(false);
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
          {messages.map((message) => {
            const sticker = ONION_HEAD_STICKERS.find(([id]) => message.text === `:onion-${id}:`);
            return (
              <div key={message.id} className={`chat-bubble ${sticker ? styles.stickerMessage : ""}`} data-mine={message.mine}>
                <span className="sr-only">{message.mine ? "You: " : "Peer: "}</span>
                {sticker ? (
                  <Image
                    src={`/stickers/onion-head/${sticker[0]}.gif`}
                    alt={`Onion Head: ${sticker[1]}`}
                    width={64}
                    height={64}
                    unoptimized
                  />
                ) : message.text}
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={submit}
          className={`chat-form ${styles.composer}`}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !emojiOpen) return;
            event.preventDefault();
            setEmojiOpen(false);
            emojiButtonRef.current?.focus();
          }}
        >
          <div id={emojiId} className={styles.picker} hidden={!emojiOpen} role="group" aria-label="Emoji and GIF picker" ref={emojiPickerRef}>
            <div className={styles.pickerModes}>
              <button type="button" aria-pressed={pickerMode === "emoji"} onClick={() => setPickerMode("emoji")}>Emoji</button>
              <button type="button" aria-pressed={pickerMode === "gif"} onClick={() => setPickerMode("gif")}>Onion Head GIFs</button>
            </div>
            {pickerMode === "emoji" ? (
              <div className={styles.emojiPicker}>
                {CHAT_EMOJIS.map(([emoji, name]) => (
                  <button type="button" key={emoji} title={name} aria-label={name} onClick={() => insertEmoji(emoji)}>
                    {emoji}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div className={styles.stickerPicker}>
                  {ONION_HEAD_STICKERS.map(([id, name]) => (
                    <button type="button" key={id} title={name} aria-label={`Send Onion Head: ${name}`} onClick={() => sendSticker(id)}>
                      <Image src={`/stickers/onion-head/${id}.gif`} alt="" width={44} height={44} unoptimized />
                    </button>
                  ))}
                </div>
                <p className={styles.stickerCredit}>
                  Onion Head by Ethan Liu · <a href="https://www.adiumxtras.com/index.php?a=xtras&xtra_id=5003" target="_blank" rel="noreferrer">Source</a>
                  {" · "}<a href="https://creativecommons.org/share-your-work/cclicenses/" target="_blank" rel="noreferrer">CC BY-NC-ND</a>
                </p>
              </>
            )}
          </div>
          <div className={styles.composerRow}>
            <button
              ref={emojiButtonRef}
              type="button"
              className={`action action-secondary ${styles.emojiToggle}`}
              aria-label="Emoji and GIF picker"
              aria-expanded={emojiOpen}
              aria-controls={emojiId}
              disabled={!connected}
              onClick={() => setEmojiOpen(!emojiOpen)}
            >
              <span aria-hidden="true">☺</span>
            </button>
            <input
              ref={inputRef}
              aria-label="Message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={connected ? "Write a message…" : "Connecting…"}
              disabled={!connected}
            />
            <button type="submit" disabled={!connected || !draft.trim()} className="action action-primary">Send</button>
          </div>
        </form>
      </section>
    </>
  );
}
