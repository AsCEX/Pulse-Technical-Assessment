"use client";

import { useEffect, useId, useRef, useState } from "react";
import styles from "./ChatPanel.module.css";

export default function EndChatDialog({
  onClose,
  onEnd,
  onBlock,
}: {
  onClose: () => void;
  onEnd: () => void;
  onBlock: () => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  async function block() {
    setSaving(true);
    setError(false);
    try {
      await onBlock();
    } catch {
      setError(true);
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="connection-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <h2 id={titleId}>Leave this chat?</h2>
      <p id={descriptionId}>
        Choose “Leave &amp; don’t reconnect” to prevent either of you from inviting the other
        again during this session. They’ll just see that the chat ended.
      </p>
      {error && <p className={styles.exitError} role="alert">Couldn’t save the block. Try again or choose Leave chat.</p>}
      <div className={styles.exitActions}>
        <button type="button" className="action action-danger" onClick={block} disabled={saving}>
          {saving ? "Saving…" : "Leave & don’t reconnect"}
        </button>
        <button type="button" className="action action-secondary" onClick={onClose} disabled={saving}>
          Keep chatting
        </button>
        <button type="button" className="action action-secondary" onClick={onEnd} disabled={saving}>
          Leave chat
        </button>
      </div>
    </dialog>
  );
}
