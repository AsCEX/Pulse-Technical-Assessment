"use client";

import { useEffect, useRef, useState } from "react";
import Brand from "./components/Brand";
import EntryGate from "./components/EntryGate";
import WorldMap from "./components/WorldMap";
import ConnectionPrompt from "./components/ConnectionPrompt";
import ChatPanel, { type ChatMessage } from "./components/ChatPanel";
import VideoPanel from "./components/VideoPanel";
import { join, leave, poll, sendSignal } from "@/lib/api";
import { PeerSession, type DescType, type PeerControl } from "@/lib/webrtc";
import { POLL_INTERVAL_MS } from "@/lib/presence";
import { type PeerDot, type SignalMsg } from "@/lib/types";

type Conn =
  | { kind: "idle" }
  | { kind: "requesting"; peerId: string }
  | { kind: "incoming"; peerId: string }
  | { kind: "connecting"; peerId: string }
  | { kind: "connected"; peerId: string };

type VideoState = "none" | "requesting" | "incoming" | "active";

const REQUEST_TIMEOUT_MS = 30_000;
const CONNECTION_TIMEOUT_MS = 25_000;

export default function Home() {
  const [phase, setPhase] = useState<"gate" | "live">("gate");
  const [sessionId, setSessionId] = useState(() => crypto.randomUUID());
  const [mapStatus, setMapStatus] = useState<"loading" | "online" | "retrying">("loading");
  const [peers, setPeers] = useState<PeerDot[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [myLocation, setMyLocation] = useState<{ lat: number; lng: number } | null>(
    null,
  );

  const [conn, _setConn] = useState<Conn>({ kind: "idle" });
  const connRef = useRef<Conn>(conn);
  const setConn = (c: Conn) => {
    connRef.current = c;
    _setConn(c);
  };

  const [video, _setVideo] = useState<VideoState>("none");
  const videoRef = useRef<VideoState>(video);
  const setVideo = (v: VideoState) => {
    videoRef.current = v;
    _setVideo(v);
  };

  const peerRef = useRef<PeerSession | null>(null);
  const msgId = useRef(0);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showNotice(text: string) {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3500);
  }

  function addMessage(mine: boolean, text: string) {
    setMessages((prev) => [...prev, { id: msgId.current++, mine, text }]);
  }

  function teardown(message?: string) {
    if (requestTimer.current) clearTimeout(requestTimer.current);
    peerRef.current?.close();
    peerRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setVideo("none");
    setMessages([]);
    setConn({ kind: "idle" });
    if (message) showNotice(message);
  }

  function notifyPeer(peerId: string, type: "cancel" | "decline" | "end") {
    void sendSignal(sessionId, peerId, type).catch(() => {});
  }

  function startPeer(peerId: string, initiator: boolean) {
    if (requestTimer.current) clearTimeout(requestTimer.current);
    setConn({ kind: "connecting", peerId });

    const fail = (message: string) => {
      if (peerRef.current !== ps) return;
      notifyPeer(peerId, "end");
      teardown(message);
    };
    let ps: PeerSession;
    try {
      ps = new PeerSession(initiator, {
        onSignal: (type: DescType, payload: string) => {
          void sendSignal(sessionId, peerId, type, payload).catch(() => {
            if (type !== "ice") fail("Couldn’t exchange connection details. Try again.");
          });
        },
        onChat: (text) => addMessage(false, text),
        onControl: (ctrl) => handleControl(ctrl),
        onRemoteStream: (stream) => setRemoteStream(stream),
        onConnectionState: (state) => {
          if (state === "failed") fail("Couldn’t establish a direct connection.");
        },
        onNegotiationError: () => fail("Couldn’t set up the connection. Try again."),
        onChannelOpen: () => {
          if (peerRef.current !== ps) return;
          if (requestTimer.current) clearTimeout(requestTimer.current);
          setConn({ kind: "connected", peerId });
        },
      });
    } catch {
      notifyPeer(peerId, initiator ? "end" : "decline");
      teardown("This browser couldn’t start a peer connection.");
      return;
    }
    peerRef.current = ps;
    requestTimer.current = setTimeout(
      () => fail("Connection timed out. Try again."),
      CONNECTION_TIMEOUT_MS,
    );
    return ps;
  }

  function handleControl(ctrl: PeerControl) {
    const ps = peerRef.current;
    switch (ctrl) {
      case "video-request":
        if (videoRef.current === "none") setVideo("incoming");
        break;
      case "video-accept":
        if (videoRef.current === "requesting" && ps) {
          ps.startVideo()
            .then((stream) => {
              setLocalStream(stream);
              setVideo("active");
            })
            .catch(() => {
              setVideo("none");
              ps.sendControl("video-end");
              showNotice("Camera unavailable.");
            });
        }
        break;
      case "video-decline":
        if (videoRef.current === "requesting") {
          setVideo("none");
          showNotice("Video declined.");
        }
        break;
      case "video-end":
        ps?.stopVideo();
        setLocalStream(null);
        setRemoteStream(null);
        setVideo("none");
        break;
    }
  }

  function requestConnection(peerId: string) {
    if (connRef.current.kind !== "idle") return;
    const request = { kind: "requesting", peerId } as const;
    setConn(request);
    void sendSignal(sessionId, peerId, "request").catch(() => {
      if (connRef.current === request) teardown("Couldn’t send the invitation. Try again.");
    });
    requestTimer.current = setTimeout(() => {
      if (
        connRef.current.kind === "requesting" &&
        connRef.current.peerId === peerId
      ) {
        notifyPeer(peerId, "cancel");
        teardown("No answer.");
      }
    }, REQUEST_TIMEOUT_MS);
  }

  function cancelRequest() {
    if (connRef.current.kind === "requesting") {
      notifyPeer(connRef.current.peerId, "cancel");
    }
    teardown();
  }

  function acceptIncoming() {
    if (connRef.current.kind !== "incoming") return;
    const peerId = connRef.current.peerId;
    const peer = startPeer(peerId, false);
    if (!peer) return;
    void sendSignal(sessionId, peerId, "accept").catch(() => {
      if (peerRef.current !== peer) return;
      notifyPeer(peerId, "end");
      teardown("Couldn’t accept the invitation. Try again.");
    });
  }

  function declineIncoming() {
    if (connRef.current.kind !== "incoming") return;
    notifyPeer(connRef.current.peerId, "decline");
    setConn({ kind: "idle" });
  }

  function endConnection() {
    const c = connRef.current;
    if (c.kind === "connecting" || c.kind === "connected") {
      notifyPeer(c.peerId, "end");
    }
    teardown();
  }

  function startVideoRequest() {
    if (videoRef.current !== "none" || !peerRef.current) return;
    setVideo("requesting");
    peerRef.current.sendControl("video-request");
  }

  function acceptVideo() {
    const ps = peerRef.current;
    if (!ps) return;
    ps.startVideo()
      .then((stream) => {
        setLocalStream(stream);
        ps.sendControl("video-accept");
        setVideo("active");
      })
      .catch(() => {
        ps.sendControl("video-decline");
        setVideo("none");
        showNotice("Camera unavailable.");
      });
  }

  function declineVideo() {
    peerRef.current?.sendControl("video-decline");
    setVideo("none");
  }

  function endVideo() {
    const ps = peerRef.current;
    ps?.stopVideo();
    ps?.sendControl("video-end");
    setLocalStream(null);
    setRemoteStream(null);
    setVideo("none");
  }

  function processSignal(sig: SignalMsg) {
    switch (sig.type) {
      case "request": {
        if (connRef.current.kind === "idle") {
          setConn({ kind: "incoming", peerId: sig.fromId });
        } else {
          notifyPeer(sig.fromId, "decline");
        }
        break;
      }
      case "accept": {
        const c = connRef.current;
        if (c.kind === "requesting" && c.peerId === sig.fromId) {
          startPeer(sig.fromId, true);
        }
        break;
      }
      case "decline": {
        const c = connRef.current;
        if (c.kind === "requesting" && c.peerId === sig.fromId) {
          if (requestTimer.current) clearTimeout(requestTimer.current);
          teardown("Request declined.");
        }
        break;
      }
      case "offer":
      case "answer":
      case "ice": {
        const c = connRef.current;
        const peerId =
          c.kind === "connecting" || c.kind === "connected" ? c.peerId : null;
        if (peerRef.current && peerId === sig.fromId) {
          const peer = peerRef.current;
          void peer.handleSignal(sig.type as DescType, sig.payload ?? "").catch(() => {
            if (peerRef.current !== peer) return;
            notifyPeer(sig.fromId, "end");
            teardown("Couldn’t process the connection details. Try again.");
          });
        }
        break;
      }
      case "cancel": {
        const c = connRef.current;
        if (c.kind === "incoming" && c.peerId === sig.fromId) {
          teardown("Invitation withdrawn.");
        } else if (c.kind === "connecting" && c.peerId === sig.fromId) {
          notifyPeer(sig.fromId, "end");
          teardown("Invitation withdrawn.");
        }
        break;
      }
      case "end": {
        const c = connRef.current;
        if (
          (c.kind === "incoming" ||
            c.kind === "requesting" ||
            c.kind === "connecting" ||
            c.kind === "connected") &&
          c.peerId === sig.fromId
        ) {
          if (c.kind === "incoming") setConn({ kind: "idle" });
          else teardown("Stranger disconnected.");
        }
        break;
      }
    }
  }

  const processSignalRef = useRef(processSignal);
  useEffect(() => {
    processSignalRef.current = processSignal;
  });

  useEffect(() => {
    if (phase !== "live" || !sessionId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      try {
        const data = await poll(sessionId);
        if (!active) return;
        setMapStatus("online");
        setPeers(data.peers);
        for (const s of data.signals) processSignalRef.current(s);
      } catch {
        if (active) setMapStatus("retrying");
      }
      if (active) timer = setTimeout(tick, POLL_INTERVAL_MS);
    };
    tick();

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [phase, sessionId]);

  useEffect(() => {
    if (!sessionId || phase !== "live") return;
    const onLeave = () => leave(sessionId);
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [sessionId, phase]);

  async function handleReady(lat: number, lng: number) {
    await join(sessionId, lat, lng);
    setMyLocation({ lat, lng });
    setPhase("live");
  }

  function goOffline() {
    const current = connRef.current;
    if (current.kind === "incoming") declineIncoming();
    else if (current.kind === "requesting") cancelRequest();
    else endConnection();
    leave(sessionId);
    setPeers([]);
    setMapStatus("loading");
    setSessionId(crypto.randomUUID());
    setNotice(null);
    setPhase("gate");
  }

  if (phase === "gate") {
    return <EntryGate onReady={handleReady} />;
  }

  const inChat = conn.kind === "connecting" || conn.kind === "connected";

  return (
    <main className="live-shell">
      <header className="live-header">
        <Brand />
        <button className="action action-secondary" onClick={goOffline}>Go offline</button>
      </header>
      <div className="live-stage">
        <WorldMap
          peers={peers}
          status={mapStatus}
          me={myLocation}
          onPeerClick={requestConnection}
          canConnect={conn.kind === "idle" && mapStatus === "online"}
        />

        {notice && conn.kind !== "requesting" && video !== "requesting" && (
          <div className="live-toast" role="status">
            {notice}
          </div>
        )}

        {conn.kind === "requesting" && (
          <div className="live-toast">
            <span role="status">Waiting for a reply…</span>
            <button
              onClick={cancelRequest}
              className="action action-secondary"
            >
              Cancel
            </button>
          </div>
        )}

        {conn.kind === "incoming" && (
          <ConnectionPrompt
            title="Someone wants to say hello"
            subtitle="Accept to open a private chat."
            acceptLabel="Accept"
            declineLabel="Decline"
            onAccept={acceptIncoming}
            onDecline={declineIncoming}
          />
        )}

        {inChat && (
          <ChatPanel
            messages={messages}
            connected={conn.kind === "connected"}
            videoBusy={video !== "none"}
            onSend={(text) => {
              peerRef.current?.sendChat(text);
              addMessage(true, text);
            }}
            onStartVideo={startVideoRequest}
            onEnd={endConnection}
          />
        )}

        {video === "requesting" && (
          <div className="live-toast" role="status">
            Waiting for them to accept video…
          </div>
        )}

        {video === "incoming" && (
          <ConnectionPrompt
            title="Start video call?"
            subtitle="The stranger wants to turn on video."
            acceptLabel="Accept"
            declineLabel="Decline"
            onAccept={acceptVideo}
            onDecline={declineVideo}
          />
        )}

        {video === "active" && (
          <VideoPanel
            localStream={localStream}
            remoteStream={remoteStream}
            onEnd={endVideo}
          />
        )}
      </div>
    </main>
  );
}
