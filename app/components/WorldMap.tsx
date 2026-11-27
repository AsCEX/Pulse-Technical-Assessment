"use client";

import { useEffect, useRef, useState } from "react";
import "mapbox-gl/dist/mapbox-gl.css";
import type { Map as MapboxMap, Marker } from "mapbox-gl";
import type { PeerDot } from "@/lib/types";
import styles from "./WorldMap.module.css";

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

export default function WorldMap({
  peers,
  status,
  me,
  onPeerClick,
  canConnect,
}: {
  peers: PeerDot[];
  status: "loading" | "online" | "retrying";
  me: { lat: number; lng: number } | null;
  onPeerClick: (id: string) => void;
  canConnect: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapboxMap | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const meMarkerRef = useRef<Marker | null>(null);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState(false);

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
        el.className = "pulse-me";
        el.title = "You are here";
        const label = document.createElement("span");
        label.className = "pulse-me-label";
        label.textContent = "You";
        el.append(label);
        meMarkerRef.current = new mapboxgl.Marker({ element: el })
          .setLngLat([me.lng, me.lat])
          .addTo(map);
      } else {
        meMarkerRef.current.setLngLat([me.lng, me.lat]);
      }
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
          el.className = "pulse-dot";
          el.type = "button";
          el.addEventListener("click", (e) => {
            e.stopPropagation();
            if (canConnectRef.current && !el.disabled) onPeerClickRef.current(peer.id);
          });
          marker = new mapboxgl.Marker({ element: el })
            .setLngLat([peer.lng, peer.lat])
            .addTo(map);
          markers.set(peer.id, marker);
        }
        marker.setLngLat([peer.lng, peer.lat]);
        const button = marker.getElement() as HTMLButtonElement;
        button.disabled = peer.busy || !canConnect;
        button.dataset.busy = String(peer.busy);
        const label = peer.busy ? "Person is in a conversation" : "Connect with this person";
        button.title = label;
        button.setAttribute("aria-label", label);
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
        <p>{status !== "online" ? "Checking who’s around…" : available > 0
          ? "Select a purple dot to say hello."
          : "Stay online to see who drops in."}</p>
      </aside>
      {ready && me && (
        <button type="button" className="action action-secondary map-recenter" onClick={recenter}>
          <span aria-hidden="true">◎</span> Recenter
        </button>
      )}
    </section>
  );
}
