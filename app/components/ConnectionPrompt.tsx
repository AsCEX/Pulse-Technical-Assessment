"use client";

import { useEffect, useId, useRef } from "react";

export default function ConnectionPrompt({
  title,
  subtitle,
  acceptLabel,
  declineLabel,
  onAccept,
  onDecline,
}: {
  title: string;
  subtitle?: string;
  acceptLabel: string;
  declineLabel: string;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="connection-dialog"
      aria-labelledby={titleId}
      aria-describedby={subtitle ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onDecline();
      }}
    >
      <span className="conversation-icon" aria-hidden="true">◎</span>
      <h2 id={titleId}>{title}</h2>
      {subtitle && <p id={descriptionId}>{subtitle}</p>}
      <div className="dialog-actions">
        <button className="action action-secondary" onClick={onDecline}>{declineLabel}</button>
        <button className="action action-primary" onClick={onAccept}>{acceptLabel}</button>
      </div>
    </dialog>
  );
}
