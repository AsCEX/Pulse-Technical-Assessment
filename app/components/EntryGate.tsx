"use client";

import { useState } from "react";
import Image from "next/image";
import Brand from "./Brand";
import HeroParticles from "./HeroParticles";
import styles from "./EntryGate.module.css";

export default function EntryGate({
  onReady,
}: {
  onReady: (lat: number, lng: number) => Promise<void>;
}) {
  const [status, setStatus] = useState<"idle" | "locating" | "joining">("idle");
  const [error, setError] = useState("");

  function enter() {
    setError("");
    if (!navigator.geolocation) {
      setError("Your browser doesn’t support location access.");
      return;
    }
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        setStatus("joining");
        try {
          await onReady(coords.latitude, coords.longitude);
        } catch {
          setError("Pulse couldn’t bring you online. Try again in a moment.");
          setStatus("idle");
        }
      },
      (err) => {
        setStatus("idle");
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Allow location access in your browser settings, then try again."
            : "We couldn’t get your location. Please try again.",
        );
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  }

  return (
    <main className={`gate ${styles.home}`}>
      <div className={styles.galaxy} aria-hidden="true">
        <Image src="/pulse-galaxy.webp" alt="" fill unoptimized preload />
      </div>
      <header className="gate-header">
        <Brand />
      </header>
      <section className="gate-hero" aria-labelledby="gate-title">
        <div className="hero-copy">
          <p className="eyebrow"><span /> Anonymous by design</p>
          <h1 id="gate-title">Meet someone<br /><em>somewhere.</em></h1>
          <p className="hero-description">
            A live globe of people open to a conversation. Find a dot, say hello,
            and see where it takes you.
          </p>
          <button className="action action-primary enter-button" onClick={enter} disabled={status !== "idle"}>
            {status === "locating" ? "Finding your location…" : status === "joining" ? "Joining the globe…" : "Enter the globe"}
            {status === "idle" && <span className="button-orbit" aria-hidden="true">◎</span>}
          </button>
          {error && <p className="entry-error" role="alert">{error}</p>}
          <p className="permission-note">Requires location access · No account needed</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-orbit orbit-outer" />
          <div className="hero-orbit orbit-inner" />
          <div className={styles.globe} />
          <HeroParticles />
          <span className="orbit-point point-one" />
          <span className="orbit-point point-two" />
        </div>
      </section>
      <footer className="gate-footer">
        <span><i aria-hidden="true" /> Your dot is moved 1–3 km from your actual location.</span>
        <span>Chats are peer-to-peer and never stored by Pulse.</span>
      </footer>
    </main>
  );
}
