"use client";

import { useEffect, useRef } from "react";

export default function VideoPanel({
  localStream,
  remoteStream,
  onEnd,
  onLeaveChat,
}: {
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onEnd: () => void;
  onLeaveChat: () => void;
}) {
  const localRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (localRef.current && localRef.current.srcObject !== localStream) {
      localRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteRef.current && remoteRef.current.srcObject !== remoteStream) {
      remoteRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  return (
    <section className="video-panel" aria-label="Video call">
      <header><span className="eyebrow"><span /> Video call</span></header>
      <div className="video-stage">
        <video ref={remoteRef} autoPlay playsInline aria-label="Peer video" className="remote-video" />
        {!remoteStream && <div className="video-wait" role="status">Waiting for their video…</div>}
        <div className="video-self">
          <video ref={localRef} autoPlay playsInline muted aria-label="Your video" />
          <span>You</span>
        </div>
      </div>
      <footer className="flex flex-wrap justify-center gap-2">
        <button type="button" className="action action-secondary" onClick={onLeaveChat}>Leave chat</button>
        <button type="button" className="action action-danger" onClick={onEnd}>End video</button>
      </footer>
    </section>
  );
}
