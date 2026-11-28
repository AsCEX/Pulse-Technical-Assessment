"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Brand from "./components/Brand";
import EntryGate from "./components/EntryGate";
import WorldMap from "./components/WorldMap";
import ConnectionPrompt from "./components/ConnectionPrompt";
import ChatPanel, { type ChatMessage } from "./components/ChatPanel";
import EndChatDialog from "./components/EndChatDialog";
import VideoPanel from "./components/VideoPanel";
import { join, leave, poll, sendSignal, SessionExpiredError } from "@/lib/api";
import { PeerSession, type DescType, type PeerControl } from "@/lib/webrtc";
import { DEFAULT_AVATAR_PROFILE, type AvatarProfile } from "@/lib/avatar";
import { applyConstellationMove, FINISH_GRACE_MS, STAR_LIMIT, type Constellation, type ConstellationMove } from "@/lib/constellation";
import { applyPrivacyOffset } from "@/lib/geo";
import { MIN_POLL_INTERVAL_MS, POLL_INTERVAL_MS } from "@/lib/presence";
import { type MapPresence, type PeerDot, type SignalMsg } from "@/lib/types";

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
  const [sessionToken, setSessionToken] = useState("");
  const [entryNotice, setEntryNotice] = useState("");
  const [mapStatus, setMapStatus] = useState<"loading" | "online" | "retrying">("loading");
  const [peers, setPeers] = useState<PeerDot[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [exitOpen, setExitOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [myLocation, setMyLocation] = useState<MapPresence | null>(null);
  const [profile, setProfile] = useState(DEFAULT_AVATAR_PROFILE);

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
  const [constellation, setConstellation] = useState<Constellation | null>(null);
  const constellationRef = useRef<Constellation | null>(null);

  const updateConstellation = useCallback((move: ConstellationMove, mine: boolean, requireDelivery = true) => {
    const current = constellationRef.current;
    const next = applyConstellationMove(current, move, mine, Date.now());
    if (next === current) return;
    if (mine && !peerRef.current?.sendConstellation(move) && requireDelivery) return false;
    constellationRef.current = next;
    setConstellation(next);
  }, []);

  useEffect(() => {
    if (!constellation || constellation.phase === "finished") return;
    const invitation = constellation.phase === "inviting";
    const grace = constellation.host ? 0 : FINISH_GRACE_MS;
    const complete = constellation.phase === "drawing" && constellation.stars.length === STAR_LIMIT;
    const delay = complete && constellation.host ? 0 : constellation.endsAt + grace - Date.now();
    const timeout = setTimeout(() => {
      if (constellationRef.current !== constellation) return;
      if (constellation.host) {
        const move: ConstellationMove = invitation
          ? { kind: "dismiss", id: constellation.id }
          : { kind: "finish", id: constellation.id, count: constellation.stars.length };
        updateConstellation(move, true, false);
      } else {
        const next: Constellation | null = invitation
          ? null
          : { ...constellation, phase: "finished", provisional: true };
        constellationRef.current = next;
        setConstellation(next);
      }
    }, Math.max(0, delay));
    return () => clearTimeout(timeout);
  }, [constellation, updateConstellation]);

  const msgId = useRef(0);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showNotice(text: string) {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3500);
  }

  function addMessage(mine: boolean, text: string) {
    const message = { id: msgId.current++, mine, text, timestamp: Date.now() };
    setMessages((prev) => [...prev, message]);
  }

  function teardown(message?: string) {
    if (requestTimer.current) clearTimeout(requestTimer.current);
    peerRef.current?.close();
    peerRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setVideo("none");
    setMessages([]);
    constellationRef.current = null;
    setConstellation(null);
    setExitOpen(false);
    setConn({ kind: "idle" });
    if (message) showNotice(message);
  }

  function notifyPeer(peerId: string, type: "cancel" | "decline" | "end") {
    void sendSignal(sessionToken, peerId, type).catch(() => {});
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
          void sendSignal(sessionToken, peerId, type, payload).catch(() => {
            if (type !== "ice") fail("Couldn’t exchange connection details. Try again.");
          });
        },
        onChat: (text) => addMessage(false, text),
        onConstellation: (move) => {
          if (peerRef.current === ps) updateConstellation(move, false);
        },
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
              if (peerRef.current !== ps || videoRef.current !== "requesting") return;
              setLocalStream(stream);
              setVideo("active");
            })
            .catch(() => {
              if (peerRef.current !== ps || videoRef.current !== "requesting") return;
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
    void sendSignal(sessionToken, peerId, "request").catch(() => {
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
    void sendSignal(sessionToken, peerId, "accept").catch(() => {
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

  async function blockAndEnd() {
    const current = connRef.current;
    if (current.kind !== "connecting" && current.kind !== "connected") return;
    const peer = peerRef.current;
    if (videoRef.current !== "none") endVideo();
    await sendSignal(sessionToken, current.peerId, "block");
    if (peerRef.current === peer) {
      setPeers((previous) => previous.filter((guest) => guest.id !== current.peerId));
      teardown("Chat ended. You won’t reconnect with this guest this session.");
    }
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
        if (peerRef.current !== ps || videoRef.current !== "incoming") return;
        setLocalStream(stream);
        ps.sendControl("video-accept");
        setVideo("active");
      })
      .catch(() => {
        if (peerRef.current !== ps || videoRef.current !== "incoming") return;
        ps.sendControl("video-decline");
        setVideo("none");
        showNotice("Camera unavailable.");
      });
  }

  function declineVideo() {
    peerRef.current?.stopVideo();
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

  function resetSession() {
    teardown();
    setMyLocation(null);
    setPeers([]);
    setMapStatus("loading");
    setSessionToken("");
    setNotice(null);
    setPhase("gate");
  }

  const processSignalRef = useRef(processSignal);
  const resetSessionRef = useRef(resetSession);
  useEffect(() => {
    processSignalRef.current = processSignal;
    resetSessionRef.current = resetSession;
  });

  useEffect(() => {
    if (phase !== "live" || !sessionToken) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      try {
        const data = await poll(sessionToken);
        if (!active) return;
        setMapStatus("online");
        setPeers(data.peers);
        for (const s of data.signals) processSignalRef.current(s);
      } catch (error) {
        if (active && error instanceof SessionExpiredError) {
          setEntryNotice("Your session expired. Enter the globe to reconnect.");
          resetSessionRef.current();
          return;
        }
        if (active) setMapStatus("retrying");
      }
      if (active) timer = setTimeout(tick, POLL_INTERVAL_MS);
    };
    timer = setTimeout(tick, MIN_POLL_INTERVAL_MS);

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [phase, sessionToken]);

  useEffect(() => {
    if (!sessionToken || phase !== "live") return;
    const onLeave = () => leave(sessionToken);
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.removeEventListener("pagehide", onLeave);
    };
  }, [sessionToken, phase]);

  async function handleReady(lat: number, lng: number, nextProfile: AvatarProfile) {
    const location = applyPrivacyOffset(lat, lng);
    setSessionToken(await join(location.lat, location.lng, nextProfile));
    setProfile(nextProfile);
    setMyLocation({ ...location, profile: nextProfile });
    setEntryNotice("");
    setPhase("live");
  }

  function goOffline() {
    leave(sessionToken);
    resetSession();
  }

  if (phase === "gate") {
    return <EntryGate onReady={handleReady} notice={entryNotice} initialProfile={profile} />;
  }

  const inChat = conn.kind === "connecting" || conn.kind === "connected";
  const chatProfile = inChat ? peers.find((peer) => peer.id === conn.peerId)?.profile : undefined;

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
            peerProfile={chatProfile}
            ownProfile={profile}
            constellation={constellation}
            onConstellation={(move) => {
              if (updateConstellation(move, true) === false) showNotice("Couldn’t send that constellation action.");
            }}
            messages={messages}
            connected={conn.kind === "connected"}
            videoBusy={video !== "none"}
            onSend={(text) => {
              peerRef.current?.sendChat(text);
              addMessage(true, text);
            }}
            onStartVideo={startVideoRequest}
            onEnd={() => setExitOpen(true)}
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
            onLeaveChat={() => setExitOpen(true)}
          />
        )}

        {inChat && exitOpen && (
          <EndChatDialog
            onClose={() => setExitOpen(false)}
            onEnd={endConnection}
            onBlock={blockAndEnd}
          />
        )}
      </div>
    </main>
  );
}
