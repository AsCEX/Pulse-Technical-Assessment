"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import "mapbox-gl/dist/mapbox-gl.css";
import type { Map as MapboxMap, Marker } from "mapbox-gl";
import { AVATARS, AVATAR_COLORS, type AvatarProfile } from "@/lib/avatar";
import type { MapPresence, PeerDot } from "@/lib/types";
import styles from "./WorldMap.module.css";

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

function makeAvatarMarker(element: HTMLElement, mine = false) {
  element.className = styles.avatarMarker;
  const avatar = document.createElement("span");
  avatar.className = styles.avatarFace;
  avatar.setAttribute("aria-hidden", "true");
  const bubble = document.createElement("span");
  bubble.className = styles.avatarBubble;
  bubble.setAttribute("aria-hidden", "true");
  bubble.dir = "auto";
  const label = document.createElement("span");
  label.className = mine ? styles.avatarSelf : styles.avatarBusy;
  label.setAttribute("aria-hidden", "true");
  label.textContent = mine ? "You" : "In chat";
  element.append(avatar, bubble, label);
}

function updateAvatarMarker(element: HTMLElement, profile: AvatarProfile, action: string) {
  const [avatar, bubble] = element.children;
  const { emoji, name } = AVATARS[profile.avatar];
  if (avatar.textContent !== emoji) avatar.textContent = emoji;
  if (bubble.textContent !== profile.statusNote) bubble.textContent = profile.statusNote;
  element.style.setProperty("--avatar-border", AVATAR_COLORS[profile.color]);
  const label = profile.statusNote ? `${action}. ${name}. Status: ${profile.statusNote}` : `${action}. ${name}.`;
  if (element.getAttribute("aria-label") !== label) element.setAttribute("aria-label", label);
}

function AvatarDetails({
  peer,
  message,
  onClose,
}: {
  peer: PeerDot;
  message: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { emoji, name } = AVATARS[peer.profile.avatar];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.avatarDetails}
      aria-labelledby="map-avatar-details-title"
      onClose={onClose}
    >
      <header className={styles.avatarDetailsHeader}>
        <span
          className={styles.avatarFace}
          style={{ "--avatar-border": AVATAR_COLORS[peer.profile.color] } as CSSProperties}
          aria-hidden="true"
        >
          {emoji}
        </span>
        <h2 id="map-avatar-details-title">{name}</h2>
      </header>
      {peer.profile.statusNote && <p className={styles.avatarNote} dir="auto">{peer.profile.statusNote}</p>}
      <p className={styles.avatarAvailability}>{message}</p>
      <form method="dialog">
        <button className="action action-secondary">Close</button>
      </form>
    </dialog>
  );
}

export default function WorldMap({
  peers,
  status,
  me,
  onPeerClick,
  canConnect,
}: {
  peers: PeerDot[];
  status: "loading" | "online" | "retrying";
  me: MapPresence | null;
  onPeerClick: (id: string) => void;
  canConnect: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapboxMap | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const meMarkerRef = useRef<Marker | null>(null);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);

  // Marker click handlers are bound once, so read the live click handler +
  // connectability through refs (synced in an effect, never during render).
  const onPeerClickRef = useRef(onPeerClick);
  const canConnectRef = useRef(canConnect);
  useEffect(() => {
    onPeerClickRef.current = onPeerClick;
    canConnectRef.current = canConnect;
  });

  // Initialise the map once.
  useEffect(() => {
    if (!TOKEN || !containerRef.current) return;
    let cancelled = false;
    const markers = markersRef.current;

    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      if (cancelled || !containerRef.current) return;
      mapboxgl.accessToken = TOKEN;
      const map = new mapboxgl.Map({
        container: containerRef.current,
        style: "mapbox://styles/mapbox/dark-v11",
        // Open centered on the user if we know where they are, else world view.
        center: me ? [me.lng, me.lat] : [0, 20],
        zoom: 1.6,
        projection: "globe",
        respectPrefersReducedMotion: true,
        attributionControl: true,
      });
      map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
      map.on("error", () => {
        if (!cancelled) setMapError(true);
      });
      map.on("load", () => {
        map.setFog({ color: "#292039", "high-color": "#3e3067", "space-color": "#0b0915", "star-intensity": 0.3 });
        if (!cancelled) setReady(true);
      });
      mapRef.current = map;
    })().catch(() => {
      if (!cancelled) setMapError(true);
    });

    return () => {
      cancelled = true;
      markers.forEach((m) => m.remove());
      markers.clear();
      meMarkerRef.current?.remove();
      meMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // `me` is only read for the initial center; we don't want to re-init on change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Show / move the user's own "you are here" pin.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !me) return;
    let cancelled = false;

    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      if (cancelled) return;
      if (!meMarkerRef.current) {
        const el = document.createElement("div");
        el.setAttribute("role", "img");
        makeAvatarMarker(el, true);
        meMarkerRef.current = new mapboxgl.Marker({ element: el })
          .setLngLat([me.lng, me.lat])
          .addTo(map);
      }
      meMarkerRef.current.setLngLat([me.lng, me.lat]);
      updateAvatarMarker(meMarkerRef.current.getElement(), me.profile, "Your map avatar");
    })();

    return () => {
      cancelled = true;
    };
  }, [me, ready]);

  // Reconcile markers whenever the peer list changes (or the map becomes ready).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let cancelled = false;

    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      if (cancelled) return;
      const markers = markersRef.current;
      const seen = new Set<string>();

      for (const peer of peers) {
        seen.add(peer.id);
        let marker = markers.get(peer.id);
        if (!marker) {
          const el = document.createElement("button");
          el.type = "button";
          el.setAttribute("role", "button");
          makeAvatarMarker(el);
          el.addEventListener("click", (e) => {
            e.stopPropagation();
            if (canConnectRef.current && el.dataset.busy === "false") {
              onPeerClickRef.current(peer.id);
            } else {
              setSelectedPeerId(peer.id);
            }
          });
          marker = new mapboxgl.Marker({ element: el })
            .setLngLat([peer.lng, peer.lat])
            .addTo(map);
          markers.set(peer.id, marker);
        }
        marker.setLngLat([peer.lng, peer.lat]);
        const button = marker.getElement() as HTMLButtonElement;
        button.dataset.busy = String(peer.busy);
        const opensDetails = peer.busy || !canConnect;
        if (opensDetails) button.setAttribute("aria-haspopup", "dialog");
        else button.removeAttribute("aria-haspopup");
        const label = peer.busy ? "In chat. View avatar"
          : opensDetails ? "View avatar" : "Connect with this person";
        updateAvatarMarker(button, peer.profile, label);
      }

      // Drop markers for peers that went offline / got filtered out.
      for (const [id, marker] of markers) {
        if (!seen.has(id)) {
          marker.remove();
          markers.delete(id);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [peers, ready, canConnect]);

  const available = peers.filter((peer) => !peer.busy).length;
  const selectedPeer = peers.find((peer) => peer.id === selectedPeerId);

  function recenter() {
    if (!me) return;
    mapRef.current?.easeTo({
      center: [me.lng, me.lat],
      zoom: 1.6,
    });
  }

  return (
    <section className={`map-frame ${styles.frame}`} aria-label="Live globe">
      <div ref={containerRef} className="map-canvas" />
      {!ready && (
        <div className="map-feedback" role="status">
          {!TOKEN ? "Mapbox isn’t configured." : mapError ? "The globe couldn’t load. Try refreshing." : "Loading the globe…"}
        </div>
      )}
      <aside className="map-info">
        <div className="map-info-meta">
          <p className="eyebrow map-status"><span data-status={status} />{
            status === "online" ? "Live now" : status === "retrying" ? "Reconnecting" : "Joining"
          }</p>
          {status === "online" && <span className="map-count">{available} available</span>}
        </div>
        <h1>Explore the globe</h1>
        <p>{status !== "online" ? "Checking who’s around…" : !canConnect
          ? "Select an avatar to view their status."
          : available > 0
          ? "Select an avatar to say hello."
          : "Stay online to see who drops in."}</p>
      </aside>
      {ready && me && (
        <button type="button" className="action action-secondary map-recenter" onClick={recenter}>
          <span aria-hidden="true">◎</span> Recenter
        </button>
      )}
      {selectedPeer && (
        <AvatarDetails
          key={selectedPeer.id}
          peer={selectedPeer}
          message={selectedPeer.busy ? "This person is in a conversation."
            : status !== "online" ? "Pulse is reconnecting."
            : canConnect ? "Available to chat."
            : "Finish your current connection before starting another."}
          onClose={() => setSelectedPeerId(null)}
        />
      )}
    </section>
  );
}
